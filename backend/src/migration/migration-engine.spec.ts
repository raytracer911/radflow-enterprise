import { Test, TestingModule } from '@nestjs/testing';
import { MigrationService } from './migration.service';
import { PreUpgradeValidatorService } from './pre-upgrade-validator.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppLogger } from '../logger/app-logger.service';
import { BackupService } from '../backup/backup.service';
import { MaintenanceModeGuard } from '../common/guards/maintenance-mode.guard';
import { ServiceUnavailableException, ExecutionContext } from '@nestjs/common';
import * as fs from 'fs';

jest.mock('fs');

describe('Migration & Maintenance Engine', () => {
  let migrationService: MigrationService;
  let preUpgradeService: PreUpgradeValidatorService;
  let prisma: PrismaService;
  let auditService: AuditService;

  const mockBackupService = {
    triggerManualBackup: jest.fn().mockResolvedValue({
      filename: 'backup-1.enc',
      path: '/backups/backup-1.enc',
    }),
    restoreBackup: jest.fn().mockResolvedValue(true),
  };

  const mockPrismaService = {
    $queryRaw: jest.fn().mockResolvedValue([{ 1: 1 }]),
    $executeRawUnsafe: jest.fn().mockResolvedValue(1),
    systemConfig: {
      findFirst: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
    },
    backupLog: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'backup-1',
        createdAt: new Date(),
        status: 'Verified',
      }),
      create: jest.fn().mockResolvedValue({}),
    },
    refreshToken: {
      count: jest.fn().mockResolvedValue(0),
    },
    user: { findMany: jest.fn().mockResolvedValue([]) },
    staff: { findMany: jest.fn().mockResolvedValue([]) },
    shift: { findMany: jest.fn().mockResolvedValue([]) },
    staffShift: { findMany: jest.fn().mockResolvedValue([]) },
    qualification: { findMany: jest.fn().mockResolvedValue([]) },
    assignment: { findMany: jest.fn().mockResolvedValue([]) },
    emergencyRequest: { findMany: jest.fn().mockResolvedValue([]) },
    theatreRequest: { findMany: jest.fn().mockResolvedValue([]) },
    report: { findMany: jest.fn().mockResolvedValue([]) },
    auditLog: { findMany: jest.fn().mockResolvedValue([]) },
    migrationHistory: {
      create: jest.fn().mockResolvedValue({ id: 'hist-1' }),
      update: jest.fn().mockResolvedValue({}),
    },
  };

  const mockAuditService = {
    logEvent: jest.fn(),
  };

  const mockLogger = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrismaService.backupLog.findFirst.mockResolvedValue({
      id: 'backup-1',
      createdAt: new Date(),
      status: 'Verified',
    });
    mockPrismaService.refreshToken.count.mockResolvedValue(0);
    mockPrismaService.systemConfig.findFirst.mockResolvedValue(null);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MigrationService,
        PreUpgradeValidatorService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: AppLogger, useValue: mockLogger },
        { provide: BackupService, useValue: mockBackupService },
      ],
    }).compile();

    migrationService = module.get<MigrationService>(MigrationService);
    preUpgradeService = module.get<PreUpgradeValidatorService>(
      PreUpgradeValidatorService,
    );
    prisma = module.get<PrismaService>(PrismaService);
    auditService = module.get<AuditService>(AuditService);
  });

  describe('PreUpgradeValidatorService', () => {
    it('should assert all environmental gates successfully', async () => {
      mockPrismaService.backupLog.findFirst.mockResolvedValue({
        id: 'backup-1',
        createdAt: new Date(),
        status: 'Verified',
      });
      mockPrismaService.refreshToken.count.mockResolvedValue(2);
      (fs.existsSync as jest.Mock).mockReturnValue(true);

      const result = await preUpgradeService.runPreUpgradeChecks();

      expect(result.databaseHealth.status).toBe('Healthy');
      expect(result.storage.status).toBe('Sufficient');
      expect(result.lastBackup.status).toBe('Valid');
      expect(result.activeSessions.count).toBe(2);
      expect(result.activeSessions.alertClinicians).toBe(true);
      expect(result.canUpgrade).toBe(true);
    });

    it('should fail canUpgrade check if no verified backup exists in the last 60 minutes', async () => {
      mockPrismaService.backupLog.findFirst.mockResolvedValue(null);

      const result = await preUpgradeService.runPreUpgradeChecks();

      expect(result.lastBackup.status).toBe('Missing_Or_Expired');
      expect(result.canUpgrade).toBe(false);
    });

    it('should create programmatic physical JSON data exports', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.writeFileSync as jest.Mock).mockImplementation(() => {});

      const result = await preUpgradeService.runSystemStateExport();

      expect(result.backupFiles.length).toBe(3);
      expect(fs.writeFileSync).toHaveBeenCalledTimes(3);
    });
  });

  describe('MigrationService Three-Script Engine', () => {
    it('should execute Upgrade -> Validate sequentially and save history on success', async () => {
      mockPrismaService.systemConfig.findFirst.mockResolvedValue(null); // No validation failure flag

      const result = await migrationService.executeMigration(
        'v1.5',
        'admin-uuid',
      );

      expect(result.success).toBe(true);
      expect(result.status).toBe('Success');
      expect(mockPrismaService.migrationHistory.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            currentVersion: 'v1.5',
            executionStatus: 'Pending',
          }),
        }),
      );
      expect(mockPrismaService.migrationHistory.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'hist-1' },
          data: { executionStatus: 'Success' },
        }),
      );
      expect(auditService.logEvent).toHaveBeenCalledWith(
        expect.any(String),
        'admin-uuid',
        expect.any(Object),
        expect.stringContaining('Migration script'),
        expect.any(String),
        expect.any(String),
      );
    });

    it('should execute Rollback script and log fail status if validation assertions fail', async () => {
      // Return FORCE_MIGRATION_VALIDATION_FAILURE = true
      mockPrismaService.systemConfig.findFirst.mockResolvedValue({
        id: 'cfg-1',
        configKey: 'FORCE_MIGRATION_VALIDATION_FAILURE',
        configValue: 'true',
      });

      await expect(
        migrationService.executeMigration('v1.5', 'admin-uuid'),
      ).rejects.toThrow(
        'Migration failed: Validation script returned an error',
      );

      expect(mockPrismaService.migrationHistory.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'hist-1' },
          data: { executionStatus: 'Failed' },
        }),
      );
      expect(auditService.logEvent).toHaveBeenCalledWith(
        expect.any(String),
        'admin-uuid',
        expect.any(Object),
        expect.stringContaining('failed'),
        expect.any(String),
        expect.any(String),
      );
    });
  });

  describe('MaintenanceModeGuard', () => {
    let guard: MaintenanceModeGuard;
    let mockConfigService: any;

    beforeEach(() => {
      mockConfigService = {
        getBoolean: jest.fn(),
      };
      guard = new MaintenanceModeGuard(mockConfigService);
    });

    it('should allow all requests when maintenance mode is disabled', async () => {
      mockConfigService.getBoolean.mockResolvedValue(false);

      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            url: '/api/v1/emergency',
          }),
        }),
      } as ExecutionContext;

      const result = await guard.canActivate(mockContext);
      expect(result).toBe(true);
    });

    it('should throw ServiceUnavailableException for write mutations when maintenance mode is active', async () => {
      mockConfigService.getBoolean.mockResolvedValue(true);

      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            url: '/api/v1/emergency',
          }),
        }),
      } as ExecutionContext;

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('should allow GET read requests when maintenance mode is active', async () => {
      mockConfigService.getBoolean.mockResolvedValue(true);

      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'GET',
            url: '/api/v1/emergency',
          }),
        }),
      } as ExecutionContext;

      const result = await guard.canActivate(mockContext);
      expect(result).toBe(true);
    });

    it('should bypass guard for configuration updates during active maintenance mode', async () => {
      mockConfigService.getBoolean.mockResolvedValue(true);

      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'PATCH',
            url: '/api/v1/config/maintenance_mode',
          }),
        }),
      } as ExecutionContext;

      const result = await guard.canActivate(mockContext);
      expect(result).toBe(true);
    });
  });
});
