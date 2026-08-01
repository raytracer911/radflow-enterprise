import { Test, TestingModule } from '@nestjs/testing';
import { HealthMonitorService } from './health-monitor.service';
import { PrismaService } from '../prisma/prisma.service';

jest.mock('fs', () => {
  const actualFs = jest.requireActual('fs');
  return {
    ...actualFs,
    writeFileSync: jest.fn(),
    existsSync: jest.fn().mockReturnValue(true),
    unlinkSync: jest.fn(),
    statfsSync: jest
      .fn()
      .mockReturnValue({ bfree: 10, bsize: 1024 * 1024 * 1024 }),
  };
});

describe('HealthMonitorService', () => {
  let service: HealthMonitorService;
  let prisma: PrismaService;

  const mockPrismaService = {
    $queryRaw: jest.fn(),
    backupLog: { findMany: jest.fn().mockResolvedValue([]) },
    integrationErrorQueue: { findMany: jest.fn().mockResolvedValue([]) },
    systemHealthLog: { create: jest.fn().mockResolvedValue({}) },
  };

  const mockNotificationQueue = {
    getJobCounts: jest.fn().mockResolvedValue({ waiting: 0, active: 0 }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HealthMonitorService,
        { provide: PrismaService, useValue: mockPrismaService },
        {
          provide: 'BullQueue_notification-queue',
          useValue: mockNotificationQueue,
        },
        {
          provide: 'REDIS_CLIENT',
          useValue: { ping: jest.fn().mockResolvedValue('PONG') },
        },
      ],
    }).compile();

    service = module.get<HealthMonitorService>(HealthMonitorService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('handleAutomatedHealthSweep', () => {
    it('should run sweep successfully when all components are healthy', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([1]);

      await service.handleAutomatedHealthSweep();

      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(mockNotificationQueue.getJobCounts).toHaveBeenCalled();
      expect(mockPrismaService.systemHealthLog.create).not.toHaveBeenCalled();
    });

    it('should create system health log if database ping fails', async () => {
      mockPrismaService.$queryRaw.mockRejectedValue(
        new Error('DB Connection Refused'),
      );

      await service.handleAutomatedHealthSweep();

      expect(mockPrismaService.systemHealthLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            serviceName: 'Database',
            status: 'Critical',
          }),
        }),
      );
    });

    it('should create system health log if Redis queue check fails', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([1]);
      mockNotificationQueue.getJobCounts.mockRejectedValue(
        new Error('Redis Connection Timeout'),
      );

      await service.handleAutomatedHealthSweep();

      expect(mockPrismaService.systemHealthLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            serviceName: 'RedisQueue',
            status: 'Critical',
          }),
        }),
      );
    });

    it('should log backup failure if failed backup logs exist', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([1]);
      mockPrismaService.backupLog.findMany.mockResolvedValue([
        { id: 'backup-1', status: 'Failed' },
      ]);

      await service.handleAutomatedHealthSweep();

      expect(mockPrismaService.systemHealthLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            serviceName: 'BackupEngine',
            status: 'Critical',
          }),
        }),
      );
    });

    it('should log integration failure warning if pending integration errors exist', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([1]);
      mockPrismaService.integrationErrorQueue.findMany.mockResolvedValue([
        { id: 'err-1', status: 'Pending_Review' },
      ]);

      await service.handleAutomatedHealthSweep();

      expect(mockPrismaService.systemHealthLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            serviceName: 'IntegrationBroker',
            status: 'Warning',
          }),
        }),
      );
    });
  });
});
