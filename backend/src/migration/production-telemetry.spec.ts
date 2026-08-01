import { Test, TestingModule } from '@nestjs/testing';
import { MigrationService } from './migration.service';
import { PreUpgradeValidatorService } from './pre-upgrade-validator.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppLogger } from '../logger/app-logger.service';
import { BackupService } from '../backup/backup.service';
import { ResourceMonitorService } from '../analytics/resource-monitor.service';
import { PerformanceTelemetryInterceptor } from '../common/interceptors/performance-telemetry.interceptor';
import { AppGateway } from '../websocket/app.gateway';
import { Queue } from 'bullmq';
import { getQueueToken } from '@nestjs/bullmq';
import { of } from 'rxjs';
import { performance } from 'perf_hooks';
import * as fs from 'fs';

jest.mock('fs');

describe('Production Telemetry & Rollback Specifications', () => {
  let migrationService: MigrationService;
  let resourceMonitorService: ResourceMonitorService;
  let interceptor: PerformanceTelemetryInterceptor;

  let prisma: PrismaService;
  let backupService: BackupService;
  let gateway: AppGateway;
  let logger: AppLogger;

  const mockPrismaService = {
    $queryRaw: jest.fn().mockResolvedValue([{ count: 3 }]),
    $executeRawUnsafe: jest.fn().mockResolvedValue(1),
    systemConfig: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'cfg-1',
        configKey: 'system_version',
        configValue: 'v1.0',
        key: 'system_version',
        value: 'v1.0',
      }),
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    backupLog: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'bk-1',
        status: 'Verified',
        createdAt: new Date(),
      }),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
    },
    refreshToken: {
      count: jest.fn().mockResolvedValue(0),
    },
    integrationErrorQueue: {
      count: jest.fn().mockResolvedValue(0),
    },
    migrationHistory: {
      create: jest.fn().mockResolvedValue({
        id: 'history-1',
        currentVersion: 'v1.5',
        scriptName: 'Upgrade',
        executionStatus: 'Pending',
      }),
      update: jest.fn().mockResolvedValue({}),
    },
  };

  const mockBackupService = {
    triggerManualBackup: jest.fn().mockResolvedValue({
      filename: 'backup-v1.0.enc',
      path: '/backups/backup-v1.0.enc',
    }),
    restoreBackup: jest.fn().mockResolvedValue(true),
  };

  const mockGateway = {
    broadcast: jest.fn(),
    server: {},
  };

  const mockLogger = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({}),
  };

  const mockQueue = {
    getJobCounts: jest.fn().mockResolvedValue({ waiting: 0, active: 0 }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MigrationService,
        PreUpgradeValidatorService,
        ResourceMonitorService,
        PerformanceTelemetryInterceptor,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: AppLogger, useValue: mockLogger },
        { provide: BackupService, useValue: mockBackupService },
        { provide: AppGateway, useValue: mockGateway },
        { provide: getQueueToken('notification-queue'), useValue: mockQueue },
      ],
    }).compile();

    migrationService = module.get<MigrationService>(MigrationService);
    resourceMonitorService = module.get<ResourceMonitorService>(
      ResourceMonitorService,
    );
    interceptor = module.get<PerformanceTelemetryInterceptor>(
      PerformanceTelemetryInterceptor,
    );

    prisma = module.get<PrismaService>(PrismaService);
    backupService = module.get<BackupService>(BackupService);
    gateway = module.get<AppGateway>(AppGateway);
    logger = module.get<AppLogger>(AppLogger);
  });

  describe('Microsecond SLA Performance Interceptor', () => {
    it('should flag and warn slow requests crossing Core API threshold (500ms)', (done) => {
      const context: any = {
        switchToHttp: () => ({
          getRequest: () => ({
            url: '/api/v1/users/profile',
            method: 'GET',
          }),
        }),
      };

      const next = {
        handle: () => of({ data: 'ok' }),
      };

      const originalNow = performance.now;
      let tick = 0;
      performance.now = jest.fn().mockImplementation(() => {
        tick += 600; // Simulate 600ms passing
        return tick;
      });

      interceptor.intercept(context, next).subscribe({
        next: () => {
          expect(mockLogger.warn).toHaveBeenCalledWith(
            expect.stringContaining(
              '[SLA BREACH] Core API SLA breached: GET /api/v1/users/profile took 600.000ms',
            ),
            'PerformanceTelemetry',
          );
          performance.now = originalNow;
        },
        complete: () => done(),
      });
    });

    it('should flag and warn slow requests crossing Emergency Notifications threshold (5000ms)', (done) => {
      const context: any = {
        switchToHttp: () => ({
          getRequest: () => ({
            url: '/api/v1/emergency/requests',
            method: 'POST',
          }),
        }),
      };

      const next = {
        handle: () => of({ success: true }),
      };

      const originalNow = performance.now;
      let tick = 0;
      performance.now = jest.fn().mockImplementation(() => {
        tick += 5200; // Simulate 5.2s passing
        return tick;
      });

      interceptor.intercept(context, next).subscribe({
        next: () => {
          expect(mockLogger.warn).toHaveBeenCalledWith(
            expect.stringContaining(
              '[SLA BREACH] Emergency Notifications SLA breached: POST /api/v1/emergency/requests took 5200.000ms',
            ),
            'PerformanceTelemetry',
          );
          performance.now = originalNow;
        },
        complete: () => done(),
      });
    });
  });

  describe('Resource Sampling Monitor', () => {
    it('should ingest footprints without thread blocks and broadcast metrics via ws', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      const writeSpy = jest
        .spyOn(fs, 'appendFileSync')
        .mockImplementation(() => {});
      const memorySpy = jest.spyOn(process, 'memoryUsage').mockReturnValue({
        heapUsed: 40 * 1024 * 1024,
        heapTotal: 100 * 1024 * 1024,
        rss: 120 * 1024 * 1024,
        external: 5 * 1024 * 1024,
        arrayBuffers: 0,
      });
      const cpuSpy = jest
        .spyOn(resourceMonitorService as any, 'getCpuUsage')
        .mockReturnValue(5.0);

      await resourceMonitorService.collectAndBroadcastMetrics();

      expect(mockGateway.broadcast).toHaveBeenCalledWith(
        'system_health',
        expect.objectContaining({
          server: 'healthy',
          database: 'healthy',
          backup: 'healthy',
          notification: 'healthy',
          integration: 'healthy',
          metrics: expect.objectContaining({
            cpu: 5.0,
            memoryUsed: 40,
            memoryTotal: 100,
            postgresPool: 3,
            redisQueue: 0,
          }),
        }),
      );

      expect(writeSpy).toHaveBeenCalled();
      writeSpy.mockRestore();
      memorySpy.mockRestore();
      cpuSpy.mockRestore();
    });
  });

  describe('5-Stage Upgrade Rollback Runner', () => {
    it('should trigger recovery rollbacks if validation fails', async () => {
      const registry = migrationService.getMigrationsRegistry();
      const mockScript = registry[0];

      // Force verification script failure in mock
      jest
        .spyOn(mockScript, 'validate')
        .mockRejectedValue(new Error('Validation failed mock'));
      const rollbackSpy = jest.spyOn(mockScript, 'rollback');

      await expect(
        migrationService.executeMigration(
          'v1.5',
          'actor-1',
          '127.0.0.1',
          'device-1',
        ),
      ).rejects.toThrow(
        'Migration failed: Validation script returned an error',
      );

      // Verify rollbacks
      expect(mockBackupService.restoreBackup).toHaveBeenCalledWith(
        'backup-v1.0.enc',
        'actor-1',
        'full',
      );
      expect(rollbackSpy).toHaveBeenCalled();
    });
  });
});
