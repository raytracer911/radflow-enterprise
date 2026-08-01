import { Test, TestingModule } from '@nestjs/testing';
import { AuditService } from './audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AppLogger } from '../logger/app-logger.service';
import { NotFoundException } from '@nestjs/common';

describe('AuditService', () => {
  let service: AuditService;
  let prisma: PrismaService;
  let logger: AppLogger;

  const mockPrismaService = {
    auditLog: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
    },
  };

  const mockLogger = {
    audit: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AppLogger, useValue: mockLogger },
      ],
    }).compile();

    service = module.get<AuditService>(AuditService);
    prisma = module.get<PrismaService>(PrismaService);
    logger = module.get<AppLogger>(AppLogger);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('logEvent', () => {
    it('should log audit event, call logger, and write to database', async () => {
      const mockLog = { id: 'log-1', eventType: 'TEST_EVENT' };
      mockPrismaService.auditLog.create.mockResolvedValue(mockLog);

      const result = await service.logEvent(
        'TEST_EVENT',
        'actor-1',
        { data: 'payload' },
        'Reason text',
        '127.0.0.1',
        'device-123',
        { old: 'val' },
        { new: 'val' },
      );

      expect(logger.audit).toHaveBeenCalledWith(
        'Reason text',
        'AuditService',
        expect.objectContaining({
          eventType: 'TEST_EVENT',
          actorId: 'actor-1',
          payload: { data: 'payload' },
          ipAddress: '127.0.0.1',
          deviceId: 'device-123',
          oldValue: { old: 'val' },
          newValue: { new: 'val' },
        }),
      );

      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: {
          eventType: 'TEST_EVENT',
          actorId: 'actor-1',
          payload: JSON.stringify({ data: 'payload' }),
          reason: 'Reason text',
          userId: 'actor-1',
          ipAddress: '127.0.0.1',
          deviceId: 'device-123',
          oldValue: { old: 'val' },
          newValue: { new: 'val' },
          action: 'TEST_EVENT',
          module: 'SYSTEM',
          entityType: 'System',
          metadata: { data: 'payload' },
        },
      });

      expect(result).toEqual(mockLog);
    });

    it('should fallback to default reason if not provided', async () => {
      mockPrismaService.auditLog.create.mockResolvedValue({ id: 'log-1' });

      await service.logEvent('MUTATION', 'actor-1', null);

      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            reason: 'System mutation: MUTATION',
          }),
        }),
      );
    });
  });

  describe('findAll', () => {
    it('should return paginated logs without search/sort defaults', async () => {
      mockPrismaService.auditLog.findMany.mockResolvedValue([{ id: 'log-1' }]);
      mockPrismaService.auditLog.count.mockResolvedValue(1);

      const result = await service.findAll(1, 10);
      expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
        where: {},
        skip: 0,
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: { id: true, username: true, email: true },
          },
        },
      });
      expect(result.meta.total).toBe(1);
      expect(result.meta.totalPages).toBe(1);
    });

    it('should handle search pattern and sort parameters', async () => {
      mockPrismaService.auditLog.findMany.mockResolvedValue([]);
      mockPrismaService.auditLog.count.mockResolvedValue(0);

      await service.findAll(2, 5, 'failed', 'eventType:asc');

      expect(prisma.auditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { eventType: { contains: 'failed', mode: 'insensitive' } },
              { reason: { contains: 'failed', mode: 'insensitive' } },
              { action: { contains: 'failed', mode: 'insensitive' } },
            ],
          },
          skip: 5,
          take: 5,
          orderBy: { eventType: 'asc' },
        }),
      );
    });
  });

  describe('findOne', () => {
    it('should return log if found', async () => {
      const mockLog = { id: 'log-1', eventType: 'EVENT' };
      mockPrismaService.auditLog.findUnique.mockResolvedValue(mockLog);

      const result = await service.findOne('log-1');
      expect(prisma.auditLog.findUnique).toHaveBeenCalledWith({
        where: { id: 'log-1' },
        include: {
          user: {
            select: { id: true, username: true, email: true },
          },
        },
      });
      expect(result).toEqual(mockLog);
    });

    it('should throw NotFoundException if log not found', async () => {
      mockPrismaService.auditLog.findUnique.mockResolvedValue(null);
      await expect(service.findOne('log-2')).rejects.toThrow(NotFoundException);
    });
  });
});
