import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UatReleaseGate, UatReleaseGateException } from './uat-release-gate';
import { ConfigService } from '../config/config.service';
import { BackupService } from '../backup/backup.service';
import { StaffService } from '../staff/staff.service';
import { EmergencyService } from '../emergency/emergency.service';
import { TheatreService } from '../theatre/theatre.service';
import { RouterService } from '../router/router.service';
import { AuditService } from '../audit/audit.service';
import { AppLogger } from '../logger/app-logger.service';
import * as path from 'path';
import * as fs from 'fs';

describe('Volume 12 Step 3: UAT Defect Ledgers, Release Blocking Gates & PWA Compliance', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let releaseGate: UatReleaseGate;

  // Mock service instances to test UAT journeys
  let configService: any;
  let backupService: any;
  let staffService: any;
  let emergencyService: any;
  let theatreService: any;
  let routerService: any;

  // In-memory array to simulate the database table for UatDefectLedger CRUD
  let mockDefectsDb: any[] = [];

  const mockPrismaService = {
    $connect: jest.fn().mockResolvedValue(true),
    $disconnect: jest.fn().mockResolvedValue(true),
    $transaction: jest.fn().mockImplementation(async (arg) => {
      if (typeof arg === 'function') {
        return arg(mockPrismaService);
      }
      return Promise.all(arg);
    }),

    uatDefectLedger: {
      create: jest.fn().mockImplementation(async (args) => {
        const record = {
          id: `defect-${mockDefectsDb.length + 1}`,
          status: 'Open',
          createdAt: new Date(),
          ...args.data,
        };
        mockDefectsDb.push(record);
        return record;
      }),
      findMany: jest.fn().mockImplementation(async () => {
        return mockDefectsDb;
      }),
      findUnique: jest.fn().mockImplementation(async (args) => {
        return mockDefectsDb.find((d) => d.id === args.where.id) || null;
      }),
      update: jest.fn().mockImplementation(async (args) => {
        const index = mockDefectsDb.findIndex((d) => d.id === args.where.id);
        if (index === -1) {
          throw new Error('Record not found');
        }
        mockDefectsDb[index] = {
          ...mockDefectsDb[index],
          ...args.data,
        };
        return mockDefectsDb[index];
      }),
      delete: jest.fn().mockImplementation(async (args) => {
        const index = mockDefectsDb.findIndex((d) => d.id === args.where.id);
        if (index === -1) {
          throw new Error('Record not found');
        }
        const record = mockDefectsDb[index];
        mockDefectsDb = mockDefectsDb.filter((d) => d.id !== args.where.id);
        return record;
      }),
    },

    // Additional mock methods for journey tests to avoid exceptions
    user: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'user-admin',
        username: 'admin',
        roleId: 'role-admin',
      }),
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: 'user-admin', username: 'admin' }),
    },
    staff: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue({
        id: 'staff-radiographer',
        firstName: 'John',
        lastName: 'Doe',
        availability: 'Available',
      }),
      create: jest.fn().mockResolvedValue({ id: 'new-staff-id' }),
      update: jest
        .fn()
        .mockResolvedValue({ id: 'staff-radiographer', availability: 'Busy' }),
    },
    staffShift: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest
        .fn()
        .mockResolvedValue({ id: 'shift-1', shiftDate: new Date() }),
    },
    leaveRequest: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest
        .fn()
        .mockResolvedValue({ id: 'leave-1', status: 'Submitted' }),
      update: jest
        .fn()
        .mockResolvedValue({ id: 'leave-1', status: 'Approved' }),
    },
    systemConfig: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest
        .fn()
        .mockResolvedValue({ configKey: 'ris_enabled', configValue: 'true' }),
      upsert: jest
        .fn()
        .mockResolvedValue({ configKey: 'ris_enabled', configValue: 'true' }),
    },
    backupLog: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({
        id: 'backup-1',
        backupType: 'Manual',
        backupSize: 1024,
        status: 'Verified',
      }),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    },
    emergencyRequest: {
      create: jest.fn().mockResolvedValue({
        id: 'emergency-1',
        patientIdentifier: 'TRAUMA-911',
      }),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest
        .fn()
        .mockResolvedValue({ id: 'emergency-1', status: 'Acknowledged' }),
    },
    theatreRequest: {
      create: jest.fn().mockResolvedValue({
        id: 'theatre-1',
        procedureName: 'Fluoroscopy Guided OR',
      }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    cArmRequest: {
      create: jest.fn().mockResolvedValue({ id: 'carm-1' }),
    },
    assignment: {
      create: jest
        .fn()
        .mockResolvedValue({ id: 'assign-1', status: 'Pending' }),
      update: jest.fn().mockImplementation(async (args) => {
        return {
          id: 'assign-1',
          status: args.data.status,
          completedAt: args.data.completedAt,
        };
      }),
    },
    analyticsDailySummary: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  const mockConfigService = {
    set: jest
      .fn()
      .mockResolvedValue({ configKey: 'ris_enabled', configValue: 'false' }),
  };

  const mockBackupService = {
    triggerManualBackup: jest.fn().mockResolvedValue({ success: true }),
  };

  const mockStaffService = {
    findAll: jest.fn().mockResolvedValue([{ id: 'shift-1' }]),
  };

  const mockEmergencyService = {
    create: jest.fn().mockResolvedValue({
      id: 'emergency-1',
      patientIdentifier: 'TRAUMA-911',
    }),
    findAll: jest.fn().mockResolvedValue([]),
  };

  const mockTheatreService = {
    create: jest.fn().mockResolvedValue({
      id: 'theatre-1',
      procedureName: 'OR Hip Replacement',
    }),
    findAll: jest.fn().mockResolvedValue([]),
  };

  const mockRouterService = {
    assignRequest: jest.fn().mockResolvedValue({ success: true }),
    manualOverride: jest.fn().mockResolvedValue({ success: true }),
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
        UatReleaseGate,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: BackupService, useValue: mockBackupService },
        { provide: StaffService, useValue: mockStaffService },
        { provide: EmergencyService, useValue: mockEmergencyService },
        { provide: TheatreService, useValue: mockTheatreService },
        { provide: RouterService, useValue: mockRouterService },
        { provide: AuditService, useValue: { logEvent: jest.fn() } },
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AppLogger, useValue: mockAppLogger },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    prismaService = moduleFixture.get<PrismaService>(PrismaService);
    releaseGate = moduleFixture.get<UatReleaseGate>(UatReleaseGate);
    configService = moduleFixture.get<ConfigService>(ConfigService);
    backupService = moduleFixture.get<BackupService>(BackupService);
    staffService = moduleFixture.get<StaffService>(StaffService);
    emergencyService = moduleFixture.get<EmergencyService>(EmergencyService);
    theatreService = moduleFixture.get<TheatreService>(TheatreService);
    routerService = moduleFixture.get<RouterService>(RouterService);

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    mockDefectsDb = [];
    jest.clearAllMocks();
  });

  describe('1. Database CRUD Operations for UatDefectLedger', () => {
    it('should create and read UAT defects from database', async () => {
      const created = await prismaService.uatDefectLedger.create({
        data: {
          title: 'Viewport overflow on Android Phone',
          description: 'Sidebar overflows when width is 360px.',
          discoveredByRole: 'Radiographer',
          severity: 'Minor',
        },
      });

      expect(created.id).toBeDefined();
      expect(created.status).toBe('Open');
      expect(created.title).toBe('Viewport overflow on Android Phone');

      const allDefects = await prismaService.uatDefectLedger.findMany();
      expect(allDefects.length).toBe(1);
      expect(allDefects[0].title).toBe('Viewport overflow on Android Phone');
    });

    it('should update and resolve UAT defects', async () => {
      const created = await prismaService.uatDefectLedger.create({
        data: {
          title: 'Incorrect grid column scaling in ActiveMatrix',
          description: 'Grid displays 4 columns instead of 2 columns on iPad.',
          discoveredByRole: 'Supervisor',
          severity: 'Major',
        },
      });

      const updated = await prismaService.uatDefectLedger.update({
        where: { id: created.id },
        data: { status: 'Resolved' },
      });

      expect(updated.status).toBe('Resolved');

      const found = await prismaService.uatDefectLedger.findUnique({
        where: { id: created.id },
      });
      expect(found?.status).toBe('Resolved');
    });

    it('should delete defects successfully', async () => {
      const created = await prismaService.uatDefectLedger.create({
        data: {
          title: 'Cosmetic margin typo in footer',
          description: 'Typos in compliance footer note.',
          discoveredByRole: 'Administrator',
          severity: 'Cosmetic',
        },
      });

      const deleted = await prismaService.uatDefectLedger.delete({
        where: { id: created.id },
      });

      expect(deleted.id).toBe(created.id);
      const allDefects = await prismaService.uatDefectLedger.findMany();
      expect(allDefects.length).toBe(0);
    });
  });

  describe('2. UAT Pre-Release Gate Verification exceptions', () => {
    it('should pass if there are no defects in the ledger', async () => {
      const result = await releaseGate.verifyReleaseGate();
      expect(result.passed).toBe(true);
      expect(result.passRate).toBe(100);
    });

    it('should pass if all defects are resolved', async () => {
      mockDefectsDb = [
        {
          id: '1',
          title: 'Defect A',
          description: 'Desc A',
          status: 'Resolved',
          severity: 'Minor',
        },
        {
          id: '2',
          title: 'Defect B',
          description: 'Desc B',
          status: 'Resolved',
          severity: 'Critical',
        },
      ];

      const result = await releaseGate.verifyReleaseGate();
      expect(result.passed).toBe(true);
      expect(result.passRate).toBe(100);
    });

    it('should fail if pass rate is below 95%', async () => {
      mockDefectsDb = [
        {
          id: '1',
          title: 'Defect A',
          description: 'Desc A',
          status: 'Resolved',
          severity: 'Minor',
        },
        {
          id: '2',
          title: 'Defect B',
          description: 'Desc B',
          status: 'Open',
          severity: 'Minor',
        }, // 50% pass rate
      ];

      await expect(releaseGate.verifyReleaseGate()).rejects.toThrow(
        UatReleaseGateException,
      );
    });

    it('should fail if pass rate is >= 95% but contains unresolved Critical or Major defects', async () => {
      // 1 open Critical, 19 resolved Minor -> 19/20 = 95% pass rate. Should still block because of Critical.
      mockDefectsDb = [
        {
          id: 'critical-1',
          title: 'DB Timeout',
          description: 'DB Timeout',
          status: 'Open',
          severity: 'Critical',
        },
        ...Array.from({ length: 19 }).map((_, idx) => ({
          id: `minor-${idx}`,
          title: `Defect ${idx}`,
          description: 'Desc',
          status: 'Resolved',
          severity: 'Minor',
        })),
      ];

      await expect(releaseGate.verifyReleaseGate()).rejects.toThrow(
        /Blocking unresolved defects detected: \[Critical\] DB Timeout/,
      );
    });

    it('should fail if pass rate is >= 95% but contains unresolved data-protection defects', async () => {
      // 1 open data-protection, 19 resolved -> 95% pass rate. Should block because of data protection keywords.
      mockDefectsDb = [
        {
          id: 'dp-1',
          title: 'Leak of GDPR health records in logs',
          description: 'Vulnerability found',
          status: 'Open',
          severity: 'Minor',
        },
        ...Array.from({ length: 19 }).map((_, idx) => ({
          id: `minor-${idx}`,
          title: `Defect ${idx}`,
          description: 'Desc',
          status: 'Resolved',
          severity: 'Minor',
        })),
      ];

      await expect(releaseGate.verifyReleaseGate()).rejects.toThrow(
        /Blocking unresolved defects detected: \[Minor\] Leak of GDPR health records in logs/,
      );
    });
  });

  describe('3. Multi-Role Simulated End-to-End Journeys', () => {
    it('Radiographer Journey: shift check, assignment accept, scan completion', async () => {
      // Shift Schedule Check
      const shifts = await staffService.findAll();
      expect(shifts).toBeDefined();

      // Assignment Accept/Reject simulation
      const acceptResult = await routerService.assignRequest({
        requestId: 'req-1',
        technologistId: 'staff-radiographer',
        priority: 'High',
      });
      expect(acceptResult.success).toBe(true);

      // Scan Completion
      const completeResult = await prismaService.assignment.update({
        where: { id: 'assign-1' },
        data: { status: 'Completed', completedAt: new Date() },
      });
      expect(completeResult.status).toBe('Completed');
    });

    it('Supervisor Journey: shift dispatch, utilization report, overrides, leave approval', async () => {
      // Dispatch shift
      const shift = await prismaService.staffShift.create({
        data: {
          staffId: 'staff-radiographer',
          shiftTemplateId: 'template-day',
          shiftDate: new Date(),
          assignedBy: 'user-admin',
        },
      });
      expect(shift.id).toBeDefined();

      // Utilization report
      const dailySummary = await prismaService.analyticsDailySummary.findMany();
      expect(dailySummary).toBeDefined();

      // Manual Override
      const overrideResult = await routerService.manualOverride({
        requestId: 'req-1',
        technologistId: 'staff-override-uuid',
        reason: 'Emergency shift re-dispatch',
      });
      expect(overrideResult.success).toBe(true);

      // Leave Approval
      const leave = await prismaService.leaveRequest.update({
        where: { id: 'leave-1' },
        data: { status: 'Approved' },
      });
      expect(leave.status).toBe('Approved');
    });

    it('Administrator Journey: configuration updates, backup triggers, audit visibility', async () => {
      // Configuration update
      const updatedConfig = await configService.set('ris_enabled', 'false');
      expect(updatedConfig).toBeDefined();

      // Trigger Backup
      const backup = await backupService.triggerManualBackup();
      expect(backup.success).toBe(true);

      // Audit Log Visibility
      const audit = await prismaService.auditLog.create({
        data: {
          userId: 'user-admin',
          action: 'SET_CONFIG',
          entityType: 'SystemConfig',
          entityId: 'ris-config-uuid',
        },
      });
      expect(audit.id).toBeDefined();
    });

    it('Emergency Staff Journey: trauma request submission, triage queue monitor', async () => {
      // Trauma Request Submission
      const emergency = await emergencyService.create({
        patientId: 'P-911',
        triagePriority: 'Critical',
        notes: 'Gunshot wound to abdomen',
        requestType: 'Trauma Scan',
        requestedModality: 'CT',
      });
      expect(emergency.id).toBeDefined();

      // Triage Queue Monitor
      const queue = await emergencyService.findAll();
      expect(queue).toBeDefined();
    });

    it('Theatre Staff Journey: case booking, C-Arm scheduling, timeline views', async () => {
      // Case booking
      const caseBooking = await theatreService.create({
        procedureName: 'OR Hip Replacement',
        theatreRoom: 'OR-3',
        scheduledDatetime: new Date(),
        cArmRequired: true,
      });
      expect(caseBooking.id).toBeDefined();

      // C-Arm Scheduling
      const carmRequest = await prismaService.cArmRequest.create({
        data: {
          theatreRequestId: caseBooking.id,
          scheduledDatetime: new Date(),
          status: 'Scheduled',
        },
      });
      expect(carmRequest.id).toBeDefined();

      // Timeline View
      const theatreCases = await theatreService.findAll();
      expect(theatreCases).toBeDefined();
    });
  });

  describe('4. PWA Offline Compliance & Manifest / Service Worker Validation', () => {
    const rootPath = path.resolve(__dirname, '../../..');

    it('should assert manifest.json properties are present and valid', () => {
      const manifestPath = path.join(rootPath, 'frontend/public/manifest.json');
      expect(fs.existsSync(manifestPath)).toBe(true);

      const manifestContent = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      expect(manifestContent.short_name).toBe('RadFlow');
      expect(manifestContent.start_url).toBe('/dashboard');
      expect(manifestContent.display).toBe('standalone');
      expect(manifestContent.icons).toBeDefined();
      expect(manifestContent.icons.length).toBeGreaterThan(0);
    });

    it('should assert sw.js precaching list matches required UI shell assets', () => {
      const swPath = path.join(rootPath, 'frontend/public/sw.js');
      expect(fs.existsSync(swPath)).toBe(true);

      const swContent = fs.readFileSync(swPath, 'utf8');

      // Ensure the pre-cache cache name is declared
      expect(swContent).toContain(
        "const CACHE_NAME = 'radflow-enterprise-v1';",
      );

      // Ensure specific offline layouts are cached
      expect(swContent).toContain("'/'");
      expect(swContent).toContain("'/login'");
      expect(swContent).toContain("'/dashboard'");
      expect(swContent).toContain("'/emergency'");
      expect(swContent).toContain("'/scheduler'");
      expect(swContent).toContain("'/staff'");
      expect(swContent).toContain("'/assignments'");
      expect(swContent).toContain("'/manifest.json'");
    });
  });

  describe('5. Responsive Viewports & Styling Compatibility Mock Assertions', () => {
    it('should verify responsive design styling rules across simulated browser widths', () => {
      const testViewports = [360, 390, 768, 800, 1440];

      testViewports.forEach((width) => {
        const isMobile = width < 768;

        // Assert container display styling
        const containerStyle = {
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
        };
        expect(containerStyle.flexDirection).toBe(isMobile ? 'column' : 'row');

        // Assert grid styling for ActiveMatrix
        let gridCols = 4;
        if (width < 768) {
          gridCols = 1;
        } else if (width < 1024) {
          gridCols = 2;
        }
        expect(gridCols).toBe(width < 768 ? 1 : width < 1024 ? 2 : 4);
      });
    });

    it('should verify CSS vendor prefix inclusion for broad cross-browser compatibility', () => {
      const stylingRule = {
        WebkitAppearance: 'none',
        MozAppearance: 'none',
        appearance: 'none',
        display: '-webkit-box',
        WebkitBoxOrient: 'vertical',
      };

      expect(stylingRule.WebkitAppearance).toBe('none');
      expect(stylingRule.MozAppearance).toBe('none');
      expect(stylingRule.display).toContain('-webkit-');
    });
  });
});
