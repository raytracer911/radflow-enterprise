import { Test, TestingModule } from '@nestjs/testing';
import { ResourceMonitorService } from './resource-monitor.service';
import { PrismaService } from '../prisma/prisma.service';
import { AppGateway } from '../websocket/app.gateway';
import { AppLogger } from '../logger/app-logger.service';
import { Queue } from 'bullmq';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('fs', () => {
  const originalFs = jest.requireActual('fs');
  return {
    ...originalFs,
    existsSync: jest.fn(),
    mkdirSync: jest.fn(),
    appendFileSync: jest.fn(),
  };
});

describe('ResourceMonitorService', () => {
  let service: ResourceMonitorService;
  let prisma: PrismaService;
  let gateway: AppGateway;
  let logger: AppLogger;
  let queue: Queue;

  const mockPrismaService = {
    $queryRaw: jest.fn(),
    backupLog: {
      findFirst: jest.fn(),
    },
    systemConfig: {
      findMany: jest.fn(),
    },
    integrationErrorQueue: {
      count: jest.fn(),
    },
  };

  const mockGateway = {
    broadcast: jest.fn(),
  };

  const mockLogger = {
    error: jest.fn(),
  };

  const mockQueue = {
    getJobCounts: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ResourceMonitorService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AppGateway, useValue: mockGateway },
        { provide: AppLogger, useValue: mockLogger },
        { provide: 'BullQueue_notification-queue', useValue: mockQueue },
      ],
    }).compile();

    service = module.get<ResourceMonitorService>(ResourceMonitorService);
    prisma = module.get<PrismaService>(PrismaService);
    gateway = module.get<AppGateway>(AppGateway);
    logger = module.get<AppLogger>(AppLogger);
    queue = module.get<Queue>('BullQueue_notification-queue');
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('onModuleInit', () => {
    it('should create logs directory if it does not exist', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);
      service.onModuleInit();
      expect(fs.mkdirSync).toHaveBeenCalledWith(
        path.resolve(process.cwd(), 'logs'),
        { recursive: true },
      );
    });

    it('should not create logs directory if it exists', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      service.onModuleInit();
      expect(fs.mkdirSync).not.toHaveBeenCalled();
    });
  });

  describe('collectAndBroadcastMetrics', () => {
    let memoryUsageSpy: jest.SpyInstance;
    let cpuUsageSpy: jest.SpyInstance;

    beforeEach(() => {
      memoryUsageSpy = jest.spyOn(process, 'memoryUsage').mockReturnValue({
        heapUsed: 40 * 1024 * 1024,
        heapTotal: 100 * 1024 * 1024,
        rss: 120 * 1024 * 1024,
        external: 10 * 1024 * 1024,
        arrayBuffers: 0,
      });
      cpuUsageSpy = jest.spyOn(process, 'cpuUsage').mockReturnValue({
        user: 1000,
        system: 1000,
      });
    });

    afterEach(() => {
      memoryUsageSpy.mockRestore();
      cpuUsageSpy.mockRestore();
    });

    it('should successfully collect and broadcast metrics in a healthy environment', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([{ count: 2 }]);
      mockQueue.getJobCounts.mockResolvedValue({ waiting: 1, active: 1 });
      mockPrismaService.backupLog.findFirst.mockResolvedValue({
        createdAt: new Date(),
        status: 'Success',
        backupSize: 1000,
      });
      mockPrismaService.systemConfig.findMany.mockResolvedValue([
        { configKey: 'ris_enabled', configValue: 'true' },
        { configKey: 'hl7_enabled', configValue: 'true' },
      ]);
      mockPrismaService.integrationErrorQueue.count.mockResolvedValue(0);

      await service.collectAndBroadcastMetrics();

      expect(fs.appendFileSync).toHaveBeenCalled();
      expect(gateway.broadcast).toHaveBeenCalledWith(
        'system_health',
        expect.any(Object),
      );

      const payload = (gateway.broadcast as jest.Mock).mock.calls[0][1];
      expect(payload.server).toBe('healthy');
      expect(payload.database).toBe('healthy');
      expect(payload.backup).toBe('healthy');
      expect(payload.notification).toBe('healthy');
      expect(payload.integration).toBe('healthy');
    });

    it('should handle db check failure and set dbStatus to unhealthy', async () => {
      mockPrismaService.$queryRaw.mockImplementation(() => {
        throw new Error('DB connection reset');
      });
      mockQueue.getJobCounts.mockResolvedValue({ waiting: 0, active: 0 });
      mockPrismaService.backupLog.findFirst.mockResolvedValue(null);
      mockPrismaService.systemConfig.findMany.mockResolvedValue([]);

      await service.collectAndBroadcastMetrics();

      const payload = (gateway.broadcast as jest.Mock).mock.calls[0][1];
      expect(payload.database).toBe('unhealthy');
      expect(payload.backup).toBe('warning');
    });

    it('should set backup warning status if last backup is older than 24 hours', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([{ count: 1 }]);
      mockQueue.getJobCounts.mockResolvedValue({ waiting: 0, active: 0 });

      const oldDate = new Date(Date.now() - 30 * 60 * 60 * 1000); // 30 hours ago
      mockPrismaService.backupLog.findFirst.mockResolvedValue({
        createdAt: oldDate,
        status: 'Success',
        backupSize: 5000,
      });
      mockPrismaService.systemConfig.findMany.mockResolvedValue([
        { configKey: 'ris_enabled', configValue: 'true' },
        { configKey: 'hl7_enabled', configValue: 'true' },
      ]);
      mockPrismaService.integrationErrorQueue.count.mockResolvedValue(0);

      await service.collectAndBroadcastMetrics();

      const payload = (gateway.broadcast as jest.Mock).mock.calls[0][1];
      expect(payload.backup).toBe('warning');
    });

    it('should set integration status to warning if there are pending errors', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([{ count: 1 }]);
      mockQueue.getJobCounts.mockResolvedValue({ waiting: 0, active: 0 });
      mockPrismaService.backupLog.findFirst.mockResolvedValue(null);
      mockPrismaService.systemConfig.findMany.mockResolvedValue([
        { configKey: 'ris_enabled', configValue: 'true' },
        { configKey: 'hl7_enabled', configValue: 'true' },
      ]);
      mockPrismaService.integrationErrorQueue.count.mockResolvedValue(3);

      await service.collectAndBroadcastMetrics();

      const payload = (gateway.broadcast as jest.Mock).mock.calls[0][1];
      expect(payload.integration).toBe('warning');
    });

    it('should set redisStatus to unhealthy if BullMQ fails', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([{ count: 1 }]);
      mockQueue.getJobCounts.mockRejectedValue(new Error('Redis timeout'));
      mockPrismaService.backupLog.findFirst.mockResolvedValue(null);
      mockPrismaService.systemConfig.findMany.mockResolvedValue([]);

      await service.collectAndBroadcastMetrics();

      const payload = (gateway.broadcast as jest.Mock).mock.calls[0][1];
      expect(payload.notification).toBe('unhealthy');
    });
  });
});
