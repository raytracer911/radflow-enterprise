import {
  PrismaService,
  EnterpriseDataRetentionException,
} from './prisma.service';
import { PrismaClient } from '@prisma/client';

describe('PrismaService Data Retention Middleware', () => {
  let prismaService: PrismaService;

  beforeEach(() => {
    process.env.BYPASS_RETENTION_GUARD = 'false';
    prismaService = new PrismaService();
  });

  afterEach(async () => {
    await prismaService.$disconnect();
  });

  it('should throw EnterpriseDataRetentionException on delete/deleteMany on protected models when guard is active', async () => {
    const protectedModels = [
      'AuditLog',
      'AssignmentHistory',
      'Report',
      'AnalyticsDailySummary',
    ];

    for (const model of protectedModels) {
      // Translate PascalCase model name to camelCase property on Prisma client
      const camelCaseModel = model.charAt(0).toLowerCase() + model.slice(1);
      const prismaModel = (prismaService as any)[camelCaseModel];

      if (prismaModel) {
        await expect(
          prismaModel.delete({
            where: { id: '00000000-0000-0000-0000-000000000000' },
          }),
        ).rejects.toThrow(EnterpriseDataRetentionException);
        await expect(prismaModel.deleteMany({})).rejects.toThrow(
          EnterpriseDataRetentionException,
        );
      } else {
        fail(`Model property ${camelCaseModel} not found on PrismaService`);
      }
    }
  });

  it('should not throw EnterpriseDataRetentionException when BYPASS_RETENTION_GUARD is true', async () => {
    process.env.BYPASS_RETENTION_GUARD = 'true';

    // It should proceed past the guard and fail with standard database/prisma error (e.g. record not found or db connection),
    // but NOT the custom EnterpriseDataRetentionException
    await expect(
      prismaService.auditLog.delete({
        where: { id: '00000000-0000-0000-0000-000000000000' },
      }),
    ).rejects.not.toThrow(EnterpriseDataRetentionException);
  });

  it('should run verifyPartitioningReadiness and log table statuses', async () => {
    const querySpy = jest
      .spyOn(PrismaClient.prototype, '$queryRawUnsafe')
      .mockResolvedValue([
        { table_name: 'audit_logs' },
        { table_name: 'notifications' },
      ]);
    const consoleLogSpy = jest
      .spyOn(console, 'log')
      .mockImplementation(() => {});

    await (prismaService as any).verifyPartitioningReadiness();

    expect(querySpy).toHaveBeenCalled();
    consoleLogSpy.mockRestore();
    querySpy.mockRestore();
  });

  it('should run createBiViews successfully and log views status', async () => {
    const execSpy = jest
      .spyOn(PrismaClient.prototype, '$executeRawUnsafe')
      .mockResolvedValue(1);
    const consoleLogSpy = jest
      .spyOn(console, 'log')
      .mockImplementation(() => {});

    await (prismaService as any).createBiViews();

    expect(execSpy).toHaveBeenCalled();
    consoleLogSpy.mockRestore();
    execSpy.mockRestore();
  });

  it('should successfully execute onModuleInit and run connection and view setup hooks', async () => {
    const connectSpy = jest
      .spyOn(PrismaClient.prototype, '$connect')
      .mockResolvedValue(undefined);
    const partSpy = jest
      .spyOn(PrismaService.prototype as any, 'verifyPartitioningReadiness')
      .mockResolvedValue(undefined as any);
    const viewSpy = jest
      .spyOn(PrismaService.prototype as any, 'createBiViews')
      .mockResolvedValue(undefined as any);

    await prismaService.onModuleInit();

    expect(connectSpy).toHaveBeenCalled();
    expect(partSpy).toHaveBeenCalled();
    expect(viewSpy).toHaveBeenCalled();

    connectSpy.mockRestore();
    partSpy.mockRestore();
    viewSpy.mockRestore();
  });

  it('should retry transaction execution when encountering transient database connectivity errors', async () => {
    let callCount = 0;
    const mockTx = jest.fn().mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        throw new Error('Connection lost to pool, ECONNRESET');
      }
      return { status: 'ok' };
    });

    jest
      .spyOn((prismaService as any).prisma, '$transaction')
      .mockImplementation(mockTx);

    const result = await prismaService.$transaction(async () => {});
    expect(result).toEqual({ status: 'ok' });
    expect(callCount).toBe(2);
  });
});
