import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BackupService } from '../backup/backup.service';
import { RouterService } from '../router/router.service';
import { ConfigService } from '../config/config.service';
import { AppLogger } from '../logger/app-logger.service';
import {
  GoLiveService,
  GoLiveBlockException,
  EnvironmentIsolationException,
  PilotAccessBlockedException,
  PilotDurationViolationException,
} from '../go-live/go-live.service';
import { HypercareMonitoringService } from '../go-live/hypercare-monitoring.service';

describe('Volume 12 Step 4: Pilot Rollouts, Smoke Testing & Hypercare (Validation Engine)', () => {
  let app: INestApplication;
  let goLiveService: GoLiveService;
  let hypercareService: HypercareMonitoringService;

  // In-memory configs db
  let configsDb: Record<string, string> = {};

  const mockPrismaService = {
    $queryRawUnsafe: jest.fn().mockResolvedValue([{ count: 1 }]),
    staff: {
      findFirst: jest.fn().mockImplementation(async (args) => {
        if (args.where.userId === 'staff-pilot') {
          return {
            id: 'staff-1',
            firstName: 'Jane',
            lastName: 'Doe',
            employmentStatus: 'Senior Radiographer',
          };
        }
        if (args.where.userId === 'staff-regular') {
          return {
            id: 'staff-2',
            firstName: 'John',
            lastName: 'Smith',
            employmentStatus: 'Junior Radiographer',
            status: 'Active',
          };
        }
        return null;
      }),
    },
    user: {
      create: jest.fn().mockImplementation(async (args) => {
        return { id: 'user-smoke-test-uuid', ...args.data };
      }),
      delete: jest.fn().mockResolvedValue(true),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-log-uuid' }),
    },
    systemHealthLog: {
      create: jest.fn().mockResolvedValue({ id: 'health-log-uuid' }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    notification: {
      count: jest.fn().mockResolvedValue(0),
    },
    backupLog: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
  };

  const mockBackupService = {
    triggerManualBackup: jest
      .fn()
      .mockResolvedValue({ path: '/backups/weekly_cutover_backup.enc' }),
  };

  const mockRouterService = {
    assignRequest: jest.fn().mockResolvedValue({ success: true }),
  };

  const mockConfigService = {
    get: jest.fn().mockImplementation(async (key: string) => {
      return configsDb[key.toLowerCase()] || '';
    }),
    getBoolean: jest.fn().mockImplementation(async (key: string) => {
      return configsDb[key.toLowerCase()] === 'true';
    }),
    set: jest.fn().mockImplementation(async (key: string, value: string) => {
      configsDb[key.toLowerCase()] = value;
      return { configKey: key, configValue: value };
    }),
    getAll: jest.fn().mockImplementation(async () => {
      return configsDb;
    }),
  };

  const mockAppLogger = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    verbose: jest.fn(),
    security: jest.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      providers: [
        GoLiveService,
        HypercareMonitoringService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: BackupService, useValue: mockBackupService },
        { provide: RouterService, useValue: mockRouterService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: AppLogger, useValue: mockAppLogger },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    goLiveService = moduleFixture.get<GoLiveService>(GoLiveService);
    hypercareService = moduleFixture.get<HypercareMonitoringService>(
      HypercareMonitoringService,
    );

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    configsDb = {
      infrastructure_ready: 'true',
      ssl_ready: 'true',
      backups_ready: 'true',
      notifications_ready: 'true',
      monitoring_ready: 'true',
      training_completed: 'true',
      uat_passed: 'true',
      documentation_approved: 'true',
      pilot_start_date: new Date(
        Date.now() - 15 * 24 * 60 * 60 * 1000,
      ).toISOString(), // 15 days ago (Clearance granted)
      hypercare_status: 'active',
      hypercare_start_date: new Date().toISOString(),
    };
    jest.clearAllMocks();
  });

  describe('1. MULTI-STAGE STAGING ENVIRONMENT ROUTER & ISOLATION', () => {
    it('should throw EnvironmentIsolationException if QA/UAT targets production database', () => {
      const originalNodeEnv = process.env.NODE_ENV;
      const originalDbUrl = process.env.DATABASE_URL;

      process.env.NODE_ENV = 'qa';
      process.env.DATABASE_URL =
        'postgres://admin:pwd@prod-db-rds.amazonaws.com/radflow';

      expect(() => goLiveService.verifyEnvironmentIsolation()).toThrow(
        EnvironmentIsolationException,
      );

      process.env.NODE_ENV = originalNodeEnv;
      process.env.DATABASE_URL = originalDbUrl;
    });

    it('should pass environment isolation if staging targets local database', () => {
      const originalNodeEnv = process.env.NODE_ENV;
      const originalDbUrl = process.env.DATABASE_URL;

      process.env.NODE_ENV = 'qa';
      process.env.DATABASE_URL =
        'postgres://postgres:postgres@localhost:51214/template1';

      expect(() => goLiveService.verifyEnvironmentIsolation()).not.toThrow();

      process.env.NODE_ENV = originalNodeEnv;
      process.env.DATABASE_URL = originalDbUrl;
    });

    it('should restrict pilot access scope exclusively to Supervisors, Admin, Senior Radiographers, and Selected Staff', async () => {
      // Admin -> Pass
      await expect(
        goLiveService.verifyPilotAccess({
          id: 'user-1',
          role: 'Administrator',
        }),
      ).resolves.toBe(true);

      // Supervisor -> Pass
      await expect(
        goLiveService.verifyPilotAccess({ id: 'user-2', role: 'Supervisor' }),
      ).resolves.toBe(true);

      // Senior Radiographer Staff -> Pass
      await expect(
        goLiveService.verifyPilotAccess({ id: 'staff-pilot', role: 'Staff' }),
      ).resolves.toBe(true);

      // regular clinician without config flags -> Block
      await expect(
        goLiveService.verifyPilotAccess({ id: 'staff-regular', role: 'Staff' }),
      ).rejects.toThrow(PilotAccessBlockedException);

      // regular clinician explicitly selected in system config -> Pass
      configsDb['pilot_user_staff-regular'] = 'true';
      await expect(
        goLiveService.verifyPilotAccess({ id: 'staff-regular', role: 'Staff' }),
      ).resolves.toBe(true);
    });

    it('should enforce strict Pilot Duration tracker (exactly 2-4 weeks required for clearance)', async () => {
      // Case A: 5 days ago (< 14 days) -> clearanceBlocked
      configsDb['pilot_start_date'] = new Date(
        Date.now() - 5 * 24 * 60 * 60 * 1000,
      ).toISOString();
      let status = await goLiveService.getPilotDurationStatus();
      expect(status.clearanceGranted).toBe(false);

      // Case B: 18 days ago (between 14 and 28 days) -> clearanceGranted
      configsDb['pilot_start_date'] = new Date(
        Date.now() - 18 * 24 * 60 * 60 * 1000,
      ).toISOString();
      status = await goLiveService.getPilotDurationStatus();
      expect(status.clearanceGranted).toBe(true);

      // Case C: 35 days ago (> 28 days) -> clearanceBlocked
      configsDb['pilot_start_date'] = new Date(
        Date.now() - 35 * 24 * 60 * 60 * 1000,
      ).toISOString();
      status = await goLiveService.getPilotDurationStatus();
      expect(status.clearanceGranted).toBe(false);
    });
  });

  describe('2. INTERACTIVE GO-LIVE READINESS CHECKLIST', () => {
    it('should assert readiness passes if all 8 required checklist parameters are true', async () => {
      const result = await goLiveService.verifyGoLiveReadiness();
      expect(result.ready).toBe(true);
      expect(Object.values(result.checklist).every(Boolean)).toBe(true);
    });

    it('should throw GoLiveBlockException if any readiness parameters are false', async () => {
      configsDb['ssl_ready'] = 'false';
      await expect(goLiveService.verifyGoLiveReadiness()).rejects.toThrow(
        GoLiveBlockException,
      );
    });
  });

  describe('3. 5-STAGE PRODUCTION GO-LIVE WORKFLOW ENGINE', () => {
    it('should execute the 5 cutover stages sequentially and disable maintenance lock', async () => {
      const result =
        await goLiveService.executeGoLiveWorkflow('user-admin-uuid');

      expect(result.success).toBe(true);
      expect(result.stages.length).toBe(5);

      // Stage names check
      expect(result.stages[0].name).toBe('Final Backup');
      expect(result.stages[1].name).toBe('Deploy');
      expect(result.stages[2].name).toBe('Validation');
      expect(result.stages[3].name).toBe('Smoke Testing');
      expect(result.stages[4].name).toBe('Go Live');

      // Verify maintenance lock is off and platform is active
      expect(configsDb['maintenance_mode']).toBe('false');
      expect(configsDb['platform_state']).toBe('active');

      // Audit logs called
      expect(mockPrismaService.auditLog.create).toHaveBeenCalled();
    });

    it('should block workflow execution if pilot duration is not met', async () => {
      // 3 days pilot run
      configsDb['pilot_start_date'] = new Date(
        Date.now() - 3 * 24 * 60 * 60 * 1000,
      ).toISOString();
      await expect(
        goLiveService.executeGoLiveWorkflow('admin'),
      ).rejects.toThrow(PilotDurationViolationException);
    });
  });

  describe('4. POST-LAUNCH ANALYTICS & HYPERCARE LOG RETENTION', () => {
    it('should aggregate metrics and scan active Hypercare window', async () => {
      const scan = await hypercareService.runHypercareScan();
      expect(scan.active).toBe(true);
      expect(scan.metrics).toBeDefined();
      expect(scan.metrics!.errors).toBeDefined();
      expect(scan.metrics!.performance).toBeDefined();
      expect(scan.metrics!.notifications).toBeDefined();
      expect(scan.metrics!.feedback).toBeDefined();
    });

    it('should trigger SRE alert on high latency/SLA breaches during Hypercare', async () => {
      // Mock performance query health logs showing latency spikes (e.g. 250ms)
      jest
        .spyOn(mockPrismaService.systemHealthLog, 'findMany')
        .mockResolvedValue([
          {
            id: '1',
            serviceName: 'DatabaseQuery',
            status: 'Warning',
            details: { durationMs: 250 },
            createdAt: new Date(),
          },
          {
            id: '2',
            serviceName: 'DatabaseQuery',
            status: 'Warning',
            details: { durationMs: 270 },
            createdAt: new Date(),
          },
        ]);

      const scan = await hypercareService.runHypercareScan();
      expect(scan.alertTriggered).toBe(true);
      expect(
        scan.alertReasons!.some((r) => r.includes('SLA response time')),
      ).toBe(true);

      // Audit SRE log alerts created in system health logs
      expect(mockPrismaService.systemHealthLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            serviceName: 'HypercareSreAlert',
            status: 'Critical',
          }),
        }),
      );
    });

    it('should terminate Hypercare monitoring once the 30-day window expires', async () => {
      // 35 days ago hypercare start
      configsDb['hypercare_start_date'] = new Date(
        Date.now() - 35 * 24 * 60 * 60 * 1000,
      ).toISOString();
      const scan = await hypercareService.runHypercareScan();
      expect(scan.active).toBe(false);
      expect(configsDb['hypercare_status']).toBe('completed');
    });
  });
});
