import { Test, TestingModule } from '@nestjs/testing';
import { BackupService } from './backup.service';
import { PrismaService } from '../prisma/prisma.service';
import { AppLogger } from '../logger/app-logger.service';
import {
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as child_process from 'child_process';
import * as crypto from 'crypto';
import { DrSimulatorService } from './dr-simulator.service';
import { DrSimulatorController } from './dr-simulator.controller';
import { AuditService } from '../audit/audit.service';

jest.mock('fs');
jest.mock('child_process');

describe('BackupService', () => {
  let service: BackupService;
  let prisma: PrismaService;
  let logger: AppLogger;

  const mockPrismaService = {
    user: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue({
        id: 'admin-uuid',
        role: { name: 'Administrator' },
      }),
    },
    role: { findMany: jest.fn().mockResolvedValue([]) },
    shift: { findMany: jest.fn().mockResolvedValue([]) },
    staff: { findMany: jest.fn().mockResolvedValue([]) },
    qualification: { findMany: jest.fn().mockResolvedValue([]) },
    assignment: { findMany: jest.fn().mockResolvedValue([]) },
    emergencyRequest: { findMany: jest.fn().mockResolvedValue([]) },
    theatreRequest: { findMany: jest.fn().mockResolvedValue([]) },
    systemConfig: { findMany: jest.fn().mockResolvedValue([]) },
    report: { findMany: jest.fn().mockResolvedValue([]) },
    auditLog: { findMany: jest.fn().mockResolvedValue([]) },
    backupLog: {
      create: jest.fn().mockResolvedValue({ id: 'mock-log-id' }),
      update: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue({
        id: 'mock-log-id',
        fileName: 'backup.enc',
        verificationStatus: 'Verified',
        status: 'Completed',
      }),
      delete: jest.fn().mockResolvedValue({}),
    },
    systemHealthLog: {
      create: jest.fn().mockResolvedValue({}),
    },
  };

  const mockLogger = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BackupService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AppLogger, useValue: mockLogger },
      ],
    }).compile();

    service = module.get<BackupService>(BackupService);
    prisma = module.get<PrismaService>(PrismaService);
    logger = module.get<AppLogger>(AppLogger);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('onModuleInit', () => {
    it('should initialize default backup directory if writable', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);
      (fs.mkdirSync as jest.Mock).mockImplementation(() => {});

      service.onModuleInit();

      expect(fs.existsSync).toHaveBeenCalledWith('/var/lib/radflow/backups');
      expect(fs.mkdirSync).toHaveBeenCalledWith('/var/lib/radflow/backups', {
        recursive: true,
      });
      expect(logger.log).toHaveBeenCalledWith(
        expect.stringContaining(
          'Backup directory initialized at /var/lib/radflow/backups',
        ),
        'BackupService',
      );
    });

    it('should fallback to local workspace backups folder if default path throws error', () => {
      (fs.existsSync as jest.Mock).mockImplementation((p) => {
        if (p === '/var/lib/radflow/backups') {
          throw new Error('Permission denied');
        }
        return false;
      });
      (fs.mkdirSync as jest.Mock).mockImplementation(() => {});

      service.onModuleInit();

      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Failed to create backup directory'),
        'BackupService',
      );
      expect(fs.mkdirSync).toHaveBeenCalledWith(
        expect.stringContaining('backups'),
        { recursive: true },
      );
    });
  });

  describe('AES-256 Encryption & Decryption', () => {
    it('should successfully encrypt and decrypt buffer data using system encryption key', () => {
      const originalText = 'Test Cryptographic Backup Integrity Check 123';
      const buffer = Buffer.from(originalText, 'utf8');

      // Call private helper methods via bracket notation casting to any
      const encrypted = (service as any).encryptBuffer(buffer);
      expect(encrypted).toBeDefined();
      expect(encrypted.length).toBeGreaterThan(16); // IV (16) + cipher block

      const decrypted = (service as any).decryptBuffer(encrypted);
      expect(decrypted.toString('utf8')).toBe(originalText);
    });
  });

  describe('chronological backup rotation sweep', () => {
    it('should prune incremental/daily backups older than 30 days', async () => {
      const logs = [
        {
          id: 'log-old-inc',
          backupType: 'Incremental',
          storageLocation: '/backups/inc_old.enc',
          createdAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000), // 31 days ago
        },
        {
          id: 'log-new-inc',
          backupType: 'Incremental',
          storageLocation: '/backups/inc_new.enc',
          createdAt: new Date(Date.now() - 25 * 24 * 60 * 60 * 1000), // 25 days ago
        },
      ];
      mockPrismaService.backupLog.findMany.mockResolvedValue(logs);
      mockPrismaService.backupLog.delete = jest.fn().mockResolvedValue({});
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.unlinkSync as jest.Mock).mockImplementation(() => {});

      await service.rotateBackups();

      expect(fs.unlinkSync).toHaveBeenCalledWith('/backups/inc_old.enc');
      expect(fs.unlinkSync).not.toHaveBeenCalledWith('/backups/inc_new.enc');
      expect(mockPrismaService.backupLog.delete).toHaveBeenCalledWith({
        where: { id: 'log-old-inc' },
      });
      expect(mockPrismaService.backupLog.delete).not.toHaveBeenCalledWith({
        where: { id: 'log-new-inc' },
      });
    });

    it('should prune weekly full backups older than 12 weeks', async () => {
      const logs = [
        {
          id: 'log-old-weekly',
          backupType: 'Weekly Full',
          storageLocation: '/backups/weekly_old.enc',
          createdAt: new Date(Date.now() - 13 * 7 * 24 * 60 * 60 * 1000), // 13 weeks ago
        },
        {
          id: 'log-new-weekly',
          backupType: 'Weekly Full',
          storageLocation: '/backups/weekly_new.enc',
          createdAt: new Date(Date.now() - 11 * 7 * 24 * 60 * 60 * 1000), // 11 weeks ago
        },
      ];
      mockPrismaService.backupLog.findMany.mockResolvedValue(logs);
      mockPrismaService.backupLog.delete = jest.fn().mockResolvedValue({});
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.unlinkSync as jest.Mock).mockImplementation(() => {});

      await service.rotateBackups();

      expect(fs.unlinkSync).toHaveBeenCalledWith('/backups/weekly_old.enc');
      expect(fs.unlinkSync).not.toHaveBeenCalledWith('/backups/weekly_new.enc');
      expect(mockPrismaService.backupLog.delete).toHaveBeenCalledWith({
        where: { id: 'log-old-weekly' },
      });
    });

    it('should prune monthly full backups older than 12 months', async () => {
      const logs = [
        {
          id: 'log-old-monthly',
          backupType: 'Monthly Full',
          storageLocation: '/backups/monthly_old.enc',
          createdAt: new Date(new Date().setMonth(new Date().getMonth() - 13)), // 13 months ago
        },
        {
          id: 'log-new-monthly',
          backupType: 'Monthly Full',
          storageLocation: '/backups/monthly_new.enc',
          createdAt: new Date(new Date().setMonth(new Date().getMonth() - 11)), // 11 months ago
        },
      ];
      mockPrismaService.backupLog.findMany.mockResolvedValue(logs);
      mockPrismaService.backupLog.delete = jest.fn().mockResolvedValue({});
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.unlinkSync as jest.Mock).mockImplementation(() => {});

      await service.rotateBackups();

      expect(fs.unlinkSync).toHaveBeenCalledWith('/backups/monthly_old.enc');
      expect(fs.unlinkSync).not.toHaveBeenCalledWith(
        '/backups/monthly_new.enc',
      );
      expect(mockPrismaService.backupLog.delete).toHaveBeenCalledWith({
        where: { id: 'log-old-monthly' },
      });
    });
  });

  describe('listAvailableBackups', () => {
    it('should list backups from database logs and map format parameters', async () => {
      const mockLogRecords = [
        {
          id: 'log-1',
          backupType: 'Weekly Full',
          backupSize: BigInt(5678),
          status: 'Verified',
          storageLocation: '/backups/full_weekly_1.enc',
          createdAt: new Date('2026-06-10T14:00:00Z'),
        },
      ];
      mockPrismaService.backupLog.findMany.mockResolvedValue(mockLogRecords);

      const list = await service.listAvailableBackups();

      expect(list.length).toBe(1);
      expect(list[0].filename).toBe('full_weekly_1.enc');
      expect(list[0].backupSize).toBe(5678);
      expect(list[0].status).toBe('Verified');
    });
  });

  describe('runBackup & triggers', () => {
    it('should generate, encrypt, and verified backup output', async () => {
      (child_process.exec as unknown as jest.Mock).mockImplementation(
        (cmd, cb) => {
          cb(new Error('pg_dump missing'), '', '');
        },
      );
      (fs.writeFileSync as jest.Mock).mockImplementation(() => {});

      // Intercept write file calls to make readFileSync verify work
      let savedBuffer: Buffer = Buffer.alloc(0);
      (fs.writeFileSync as jest.Mock).mockImplementation((path, buf) => {
        savedBuffer = buf;
      });

      const { Readable } = require('stream');
      (fs.createReadStream as jest.Mock).mockImplementation(() => {
        const readable = new Readable();
        readable._read = () => {};
        readable.push(savedBuffer);
        readable.push(null);
        return readable;
      });

      const result = await service.triggerManualBackup('weekly');

      expect(result.filename).toContain('full_weekly_');
      expect(mockPrismaService.backupLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            backupType: 'Weekly Full',
            status: 'Pending_Verification',
          }),
        }),
      );
      expect(mockPrismaService.backupLog.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'mock-log-id' },
          data: {
            status: 'Verified',
            verificationStatus: 'Verified',
          },
        }),
      );
    });

    it('should log Failed status and trigger a Critical alert to systemHealthLog if verification fails', async () => {
      (child_process.exec as unknown as jest.Mock).mockImplementation(
        (cmd, cb) => {
          cb(new Error('pg_dump missing'), '', '');
        },
      );
      (fs.writeFileSync as jest.Mock).mockImplementation(() => {});

      const { Readable } = require('stream');
      (fs.createReadStream as jest.Mock).mockImplementation(() => {
        const readable = new Readable();
        readable._read = () => {};
        readable.push(Buffer.from('malformed encrypted data'));
        readable.push(null);
        return readable;
      });

      const result = await service.triggerManualBackup('weekly');

      expect(result.filename).toContain('full_weekly_');
      expect(mockPrismaService.backupLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'Pending_Verification',
          }),
        }),
      );
      expect(mockPrismaService.backupLog.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'mock-log-id' },
          data: { status: 'Failed', verificationStatus: 'Failed' },
        }),
      );
      expect(mockPrismaService.systemHealthLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            serviceName: 'BackupService',
            status: 'Critical',
          }),
        }),
      );
    });
  });

  describe('restoreBackup', () => {
    it('should throw UnauthorizedException if actor is not an Administrator', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'user-uuid',
        role: { name: 'Supervisor' },
      });

      let error: any;
      try {
        await service.restoreBackup('backup.enc', 'user-uuid');
      } catch (err) {
        error = err;
      }

      expect(error).toBeInstanceOf(UnauthorizedException);
      expect(error.message).toContain('Permission Check Failed');
    });

    it('should throw NotFoundException if backup file does not exist', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'admin-uuid',
        role: { name: 'Administrator' },
      });
      (fs.existsSync as jest.Mock).mockReturnValue(false);

      let error: any;
      try {
        await service.restoreBackup('nonexistent.enc', 'admin-uuid');
      } catch (err) {
        error = err;
      }

      expect(error).toBeInstanceOf(NotFoundException);
    });

    it('should check integrity (checksum) and throw BadRequestException on mismatch', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'admin-uuid',
        role: { name: 'Administrator' },
      });
      (fs.existsSync as jest.Mock).mockReturnValue(true);

      const invalidPackage = {
        version: '1.0.0',
        type: 'programmatic',
        dumpedAt: new Date().toISOString(),
        checksum: 'invalid-hash-mismatch',
        payload: JSON.stringify({ configs: [] }),
      };

      const encrypted = (service as any).encryptBuffer(
        Buffer.from(JSON.stringify(invalidPackage), 'utf8'),
      );
      (fs.readFileSync as jest.Mock).mockReturnValue(encrypted);

      let error: any;
      try {
        await service.restoreBackup('backup.enc', 'admin-uuid');
      } catch (err) {
        error = err;
      }

      expect(error).toBeInstanceOf(BadRequestException);
      expect(error.message).toContain('Backup Integrity Check Failed');
    });

    it('should check compatibility version and throw BadRequestException on mismatch', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'admin-uuid',
        role: { name: 'Administrator' },
      });
      (fs.existsSync as jest.Mock).mockReturnValue(true);

      const payloadStr = JSON.stringify({ configs: [] });
      const checksum = crypto
        .createHash('sha256')
        .update(payloadStr)
        .digest('hex');

      const incompatiblePackage = {
        version: '0.9.0', // incompatible
        type: 'programmatic',
        dumpedAt: new Date().toISOString(),
        checksum,
        payload: payloadStr,
      };

      const encrypted = (service as any).encryptBuffer(
        Buffer.from(JSON.stringify(incompatiblePackage), 'utf8'),
      );
      (fs.readFileSync as jest.Mock).mockReturnValue(encrypted);

      let error: any;
      try {
        await service.restoreBackup('backup.enc', 'admin-uuid');
      } catch (err) {
        error = err;
      }

      expect(error).toBeInstanceOf(BadRequestException);
      expect(error.message).toContain('Compatibility Check Failed');
    });

    it('should parse programmatic JSON and execute transactions to restore database in full mode', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'admin-uuid',
        role: { name: 'Administrator' },
      });
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.statSync as jest.Mock).mockReturnValue({ size: 1024 });

      const mockDataPayload = {
        configs: [{ id: 'config-1', configKey: 'key', configValue: 'val' }],
      };
      const payloadStr = JSON.stringify(mockDataPayload);
      const checksum = crypto
        .createHash('sha256')
        .update(payloadStr)
        .digest('hex');

      const validPackage = {
        version: '1.0.0',
        type: 'programmatic',
        dumpedAt: new Date().toISOString(),
        checksum,
        payload: payloadStr,
        staticFiles: [
          {
            filename: 'report1.json',
            content: Buffer.from('hello').toString('base64'),
          },
        ],
      };

      const encrypted = (service as any).encryptBuffer(
        Buffer.from(JSON.stringify(validPackage), 'utf8'),
      );
      (fs.readFileSync as jest.Mock).mockReturnValue(encrypted);

      const mockTx = {
        assignmentHistory: { deleteMany: jest.fn() },
        cArmRequest: { deleteMany: jest.fn() },
        theatreRequest: { deleteMany: jest.fn(), createMany: jest.fn() },
        emergencyRequest: { deleteMany: jest.fn(), createMany: jest.fn() },
        assignment: { deleteMany: jest.fn(), createMany: jest.fn() },
        leaveRequest: { deleteMany: jest.fn() },
        staffShift: { deleteMany: jest.fn() },
        staffQualification: { deleteMany: jest.fn() },
        staff: { deleteMany: jest.fn(), createMany: jest.fn() },
        user: { deleteMany: jest.fn(), createMany: jest.fn() },
        rolePermission: { deleteMany: jest.fn() },
        permission: { deleteMany: jest.fn() },
        role: { deleteMany: jest.fn(), createMany: jest.fn() },
        qualification: { deleteMany: jest.fn(), createMany: jest.fn() },
        systemConfig: { deleteMany: jest.fn(), createMany: jest.fn() },
        report: { deleteMany: jest.fn(), createMany: jest.fn() },
      };

      const mockPrisma = prisma as any;
      mockPrisma.$transaction = jest
        .fn()
        .mockImplementation(async (callback) => {
          return callback(mockTx);
        });

      const result = await service.restoreBackup(
        'backup.enc',
        'admin-uuid',
        'full',
      );

      expect(result.success).toBe(true);
      expect(mockTx.systemConfig.deleteMany).toHaveBeenCalled();
      expect(mockTx.systemConfig.createMany).toHaveBeenCalledWith({
        data: mockDataPayload.configs,
      });
    });
  });

  describe('DrSimulatorService & Controller', () => {
    let drService: DrSimulatorService;
    let drController: DrSimulatorController;
    let auditService: AuditService;

    const mockAuditService = {
      logEvent: jest.fn().mockResolvedValue({}),
    };

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        controllers: [DrSimulatorController],
        providers: [
          DrSimulatorService,
          { provide: PrismaService, useValue: mockPrismaService },
          { provide: AuditService, useValue: mockAuditService },
          { provide: AppLogger, useValue: mockLogger },
        ],
      }).compile();

      drService = module.get<DrSimulatorService>(DrSimulatorService);
      drController = module.get<DrSimulatorController>(DrSimulatorController);
      auditService = module.get<AuditService>(AuditService);
    });

    it('should resolve system recovery metrics for valid disaster profiles', async () => {
      const profiles = [
        'SERVER_FAILURE',
        'DATABASE_FAILURE',
        'STORAGE_FAILURE',
        'NETWORK_FAILURE',
      ];
      for (const profile of profiles) {
        const result = await drService.simulateFailover(profile);
        expect(result.failoverType).toBe(profile);
        expect(result.status).toBe('Simulation_Completed');
        expect(result.rtoMinutes).toBeLessThan(240); // RTO under 4 Hours
        expect(result.rpoMinutes).toBeLessThan(15); // RPO under 15 Minutes
        expect(result.rtoStatus).toBe('Passed');
        expect(result.rpoStatus).toBe('Passed');
      }
    });

    it('should throw BadRequestException for invalid disaster profiles', async () => {
      await expect(
        drService.simulateFailover('ALIEN_INVASION'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should trigger simulation in controller and log audit event', async () => {
      const req = {
        user: { sub: 'admin-id' },
        ip: '127.0.0.1',
        headers: { 'x-device-id': 'dev-123' },
      };
      const body = { failoverType: 'SERVER_FAILURE' as const };

      const result = await drController.simulateFailover(req, body);

      expect(result.status).toBe('Simulation_Completed');
      expect(result.failoverType).toBe('SERVER_FAILURE');
      expect(auditService.logEvent).toHaveBeenCalledWith(
        'DR_FAILOVER_SIMULATION_TRIGGERED',
        'admin-id',
        expect.any(Object),
        expect.any(String),
        '127.0.0.1',
        'dev-123',
      );
    });
  });
});
