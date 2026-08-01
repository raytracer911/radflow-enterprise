import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { AuthGuard } from '../auth/guards/auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionGuard } from '../auth/guards/permission.guard';
import { ConfigController } from '../config/config.controller';
import { ConfigService } from '../config/config.service';
import { BackupController } from '../backup/backup.controller';
import { BackupService } from '../backup/backup.service';
import { StaffController } from '../staff/staff.controller';
import { StaffService } from '../staff/staff.service';
import { EmergencyController } from '../emergency/emergency.controller';
import { EmergencyService } from '../emergency/emergency.service';
import { TheatreController } from '../theatre/theatre.controller';
import { TheatreService } from '../theatre/theatre.service';
import { RouterController } from '../router/router.controller';
import { RouterService } from '../router/router.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppLogger } from '../logger/app-logger.service';

describe('Multi-Tier Endpoint Validation Matrix (Integration/E2E)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const mockPrismaService = {
    refreshToken: {
      findUnique: jest.fn().mockImplementation((args) => {
        if (args.where.id === 'session-revoked') {
          return null;
        }
        return { id: args.where.id };
      }),
    },
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
  };

  const mockAuthService = {
    login: jest.fn().mockResolvedValue({
      accessToken: 'mock-access',
      refreshToken: 'mock-refresh',
    }),
    register: jest
      .fn()
      .mockResolvedValue({ id: 'new-user-uuid', username: 'newuser' }),
    refresh: jest.fn().mockResolvedValue({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
    }),
    logout: jest.fn().mockResolvedValue({ success: true }),
    changePassword: jest.fn().mockResolvedValue({ success: true }),
    forgotPassword: jest.fn().mockResolvedValue({ success: true }),
    updateFcmToken: jest.fn().mockResolvedValue({ success: true }),
  };

  const mockConfigService = {
    getAll: jest.fn().mockResolvedValue({
      ris_enabled: 'true',
      hl7_enabled: 'true',
      maintenance_mode: 'false',
    }),
    get: jest.fn().mockImplementation((key) => {
      if (key === 'ris_enabled') return 'true';
      if (key === 'hl7_enabled') return 'true';
      return 'false';
    }),
    set: jest.fn().mockResolvedValue({}),
  };

  const mockBackupService = {
    listAvailableBackups: jest.fn().mockResolvedValue([
      {
        id: 'backup-1',
        filename: 'weekly_backup_2026.sql',
        backupSize: 1024,
        createdAt: new Date(),
        status: 'Verified',
      },
    ]),
    triggerManualBackup: jest
      .fn()
      .mockResolvedValue({ filename: 'manual_backup.sql', success: true }),
    restoreBackup: jest
      .fn()
      .mockResolvedValue({ success: true, message: 'Restore complete' }),
  };

  const mockStaffService = {
    findAll: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue({
      id: 'staff-uuid',
      firstName: 'Jane',
      lastName: 'Doe',
      availability: 'Available',
    }),
    create: jest.fn().mockResolvedValue({
      id: 'new-staff-uuid',
      firstName: 'John',
      lastName: 'Smith',
    }),
    update: jest.fn().mockResolvedValue({
      id: 'staff-uuid',
      firstName: 'Jane',
      lastName: 'Doe',
      availability: 'Available',
    }),
    softDelete: jest
      .fn()
      .mockResolvedValue({ id: 'staff-uuid', isActive: false }),
    getDepartments: jest
      .fn()
      .mockResolvedValue([{ id: 'dept-1', name: 'Radiology' }]),
  };

  const mockEmergencyService = {
    findAll: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue({
      id: 'emer-uuid',
      patientId: 'P-100',
      triagePriority: 'Critical',
    }),
    create: jest.fn().mockResolvedValue({
      id: 'emer-uuid',
      patientId: 'P-100',
      triagePriority: 'Critical',
    }),
    update: jest.fn().mockResolvedValue({
      id: 'emer-uuid',
      patientId: 'P-100',
      triagePriority: 'Critical',
    }),
    acknowledge: jest.fn().mockResolvedValue({ success: true }),
  };

  const mockTheatreService = {
    findAll: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue({
      id: 'theatre-uuid',
      patientId: 'P-200',
      roomName: 'OR-1',
    }),
    create: jest.fn().mockResolvedValue({
      id: 'theatre-uuid',
      patientId: 'P-200',
      roomName: 'OR-1',
    }),
    update: jest.fn().mockResolvedValue({
      id: 'theatre-uuid',
      patientId: 'P-200',
      roomName: 'OR-1',
    }),
  };

  const mockRouterService = {
    assignRequest: jest
      .fn()
      .mockResolvedValue({ success: true, technologistId: 'staff-uuid' }),
    manualOverride: jest.fn().mockResolvedValue({
      success: true,
      technologistId: 'staff-override-uuid',
    }),
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({}),
  };

  const mockAppLogger = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    security: jest.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [
        AuthController,
        ConfigController,
        BackupController,
        StaffController,
        EmergencyController,
        TheatreController,
        RouterController,
      ],
      providers: [
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: BackupService, useValue: mockBackupService },
        { provide: StaffService, useValue: mockStaffService },
        { provide: EmergencyService, useValue: mockEmergencyService },
        { provide: TheatreService, useValue: mockTheatreService },
        { provide: RouterService, useValue: mockRouterService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: AppLogger, useValue: mockAppLogger },
        JwtService,
        {
          provide: APP_GUARD,
          useClass: AuthGuard,
        },
        {
          provide: APP_GUARD,
          useClass: RolesGuard,
        },
        {
          provide: APP_GUARD,
          useClass: PermissionGuard,
        },
        {
          provide: 'REDIS_CLIENT',
          useValue: {
            get: jest.fn().mockResolvedValue(null),
            set: jest.fn().mockResolvedValue(null),
          },
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    jwtService = moduleFixture.get<JwtService>(JwtService);
    await app.init();

    // Mock user findUnique for PermissionGuard
    mockPrismaService.user.findUnique.mockImplementation(async (args) => {
      const id = args.where.id;
      if (id === 'admin-uuid') {
        return {
          id: 'admin-uuid',
          username: 'admin',
          role: {
            name: 'Administrator',
            rolePermissions: [
              { permission: { code: 'staff.create' } },
              { permission: { code: 'staff.view' } },
              { permission: { code: 'integration.view' } },
              { permission: { code: 'integration.create' } },
              { permission: { code: 'config.view' } },
            ],
          },
        };
      }
      if (id === 'supervisor-uuid') {
        return {
          id: 'supervisor-uuid',
          username: 'supervisor',
          role: {
            name: 'Supervisor',
            rolePermissions: [
              { permission: { code: 'staff.view' } },
              { permission: { code: 'integration.view' } },
              { permission: { code: 'config.view' } },
            ],
          },
        };
      }
      if (id === 'staff-uuid') {
        return {
          id: 'staff-uuid',
          username: 'staff',
          role: {
            name: 'Staff',
            rolePermissions: [
              { permission: { code: 'staff.view' } },
              { permission: { code: 'config.view' } },
            ],
          },
        };
      }
      return null;
    });

    // Setup JwtService spy for permissions/RBAC tokens
    jest
      .spyOn(jwtService, 'verifyAsync')
      .mockImplementation(async (token: string) => {
        if (token === 'admin-token') {
          return {
            sub: 'admin-uuid',
            role: 'Administrator',
            roles: ['Administrator'],
            sessionId: 'session-valid',
          };
        }
        if (token === 'supervisor-token') {
          return {
            sub: 'supervisor-uuid',
            role: 'Supervisor',
            roles: ['Supervisor'],
            sessionId: 'session-valid',
          };
        }
        if (token === 'staff-token') {
          return {
            sub: 'staff-uuid',
            role: 'Staff',
            roles: ['Staff'],
            sessionId: 'session-valid',
          };
        }
        if (token === 'revoked-token') {
          return {
            sub: 'staff-uuid',
            role: 'Staff',
            roles: ['Staff'],
            sessionId: 'session-revoked',
          };
        }
        throw new Error('Invalid token');
      });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('1. THE MULTI-TIER ENDPOINT VALIDATION MATRIX', () => {
    // POSITIVE TESTS
    describe('Positive Tests', () => {
      it('POST /auth/login - returns success tokens', () => {
        return request(app.getHttpServer())
          .post('/auth/login')
          .send({ username: 'validuser', password: 'ValidPassword123!' })
          .expect(200)
          .expect((res) => {
            expect(res.body.accessToken).toBeDefined();
            expect(res.body.refreshToken).toBeDefined();
          });
      });

      it('GET /config - returns configurations', () => {
        return request(app.getHttpServer())
          .get('/config')
          .set('Authorization', 'Bearer staff-token')
          .expect(200)
          .expect((res) => {
            expect(res.body.ris_enabled).toBe('true');
          });
      });

      it('GET /staff - returns staff list', () => {
        return request(app.getHttpServer())
          .get('/staff')
          .set('Authorization', 'Bearer staff-token')
          .expect(200);
      });
    });

    // NEGATIVE TESTS
    describe('Negative Tests', () => {
      it('POST /auth/login - returns 400 Bad Request if missing fields', () => {
        return request(app.getHttpServer())
          .post('/auth/login')
          .send({ username: '' })
          .expect(400);
      });

      it('POST /staff - returns 400 if invalid email schema supplied', () => {
        return request(app.getHttpServer())
          .post('/staff')
          .set('Authorization', 'Bearer admin-token')
          .send({
            firstName: 'Ahmed',
            lastName: 'Ali',
            mobileNumber: '0501234567',
            email: 'not-an-email',
          })
          .expect(400);
      });
    });

    // BOUNDARY TESTS
    describe('Boundary Tests', () => {
      it('POST /auth/register - rejects password below minimum character length boundary (12 chars)', () => {
        return request(app.getHttpServer())
          .post('/auth/register')
          .send({
            username: 'boundaryuser',
            email: 'boundary@radflow.com',
            passwordHash: 'Short1!',
            roleName: 'Staff',
          })
          .expect(400);
      });

      it('GET /emergency - rejects page values violating the minimum boundary limit (min: 1)', () => {
        return request(app.getHttpServer())
          .get('/emergency?page=-5')
          .set('Authorization', 'Bearer staff-token')
          .expect(400);
      });
    });

    // PERMISSION TESTS
    describe('Permission Tests', () => {
      it('GET /backup - rejects unauthenticated requests with 401 Unauthorized', () => {
        return request(app.getHttpServer()).get('/backup').expect(401);
      });

      it('GET /backup - rejects authenticated but insufficient role accounts with 403 Forbidden', () => {
        return request(app.getHttpServer())
          .get('/backup')
          .set('Authorization', 'Bearer staff-token')
          .expect(403);
      });

      it('GET /backup - allows Administrator role accounts', () => {
        return request(app.getHttpServer())
          .get('/backup')
          .set('Authorization', 'Bearer admin-token')
          .expect(200);
      });

      it('PATCH /config/ris - rejects Supervisor role accounts (Administrator only)', () => {
        return request(app.getHttpServer())
          .patch('/config/ris')
          .set('Authorization', 'Bearer supervisor-token')
          .send({ enabled: true })
          .expect(403);
      });
    });
  });

  describe('2. AUTHENTICATION & TRIPLE-GUARD PERIMETER PROFILING', () => {
    it('Refuses token verification if token is expired/invalid', () => {
      return request(app.getHttpServer())
        .get('/config')
        .set('Authorization', 'Bearer expired-token')
        .expect(401);
    });

    it('Refuses token validation if session has been revoked in database', () => {
      return request(app.getHttpServer())
        .get('/config')
        .set('Authorization', 'Bearer revoked-token')
        .expect(401)
        .expect((res) => {
          expect(res.body.message).toContain('Session has been invalidated');
        });
    });

    it('Validates RBAC gates across protected Staff routes', () => {
      // POST /staff requires Administrator or Supervisor
      return request(app.getHttpServer())
        .post('/staff')
        .set('Authorization', 'Bearer staff-token')
        .send({
          firstName: 'User',
          lastName: 'Test',
          mobileNumber: '0501234567',
          email: 'test@radflow.com',
        })
        .expect(403);
    });
  });
});
