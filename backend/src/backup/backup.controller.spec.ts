import { Test, TestingModule } from '@nestjs/testing';
import { BackupController } from './backup.controller';
import { BackupService } from './backup.service';
import { AuditService } from '../audit/audit.service';

describe('BackupController', () => {
  let controller: BackupController;
  let service: BackupService;
  let auditService: AuditService;

  const mockBackupService = {
    listAvailableBackups: jest.fn().mockResolvedValue([
      {
        filename: 'backup1.sql',
        sizeBytes: 100,
        createdAt: new Date().toISOString(),
        type: 'daily',
      },
    ]),
    triggerManualBackup: jest.fn().mockResolvedValue({
      filename: 'backup_manual.sql',
      path: '/var/lib/radflow/backups/backup_manual.sql',
    }),
    restoreBackup: jest.fn().mockResolvedValue({
      success: true,
      message: 'Restored successfully',
    }),
  };

  const mockAuditService = {
    logEvent: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BackupController],
      providers: [
        { provide: BackupService, useValue: mockBackupService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    controller = module.get<BackupController>(BackupController);
    service = module.get<BackupService>(BackupService);
    auditService = module.get<AuditService>(AuditService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('listBackups', () => {
    it('should call listAvailableBackups from BackupService', async () => {
      const result = await controller.listBackups();
      expect(service.listAvailableBackups).toHaveBeenCalled();
      expect(result).toEqual([
        expect.objectContaining({ filename: 'backup1.sql' }),
      ]);
    });
  });

  describe('createBackup', () => {
    it('should call triggerManualBackup with type and log event', async () => {
      const mockReq = { user: { sub: 'admin-uuid', username: 'admin' } };
      const result = await controller.createBackup(mockReq, { type: 'hourly' });
      expect(service.triggerManualBackup).toHaveBeenCalledWith('hourly');
      expect(auditService.logEvent).toHaveBeenCalledWith(
        'BACKUP_CREATED',
        'admin-uuid',
        { filename: 'backup_manual.sql', type: 'hourly' },
        expect.any(String),
        expect.any(String),
        expect.any(String),
      );
      expect(result).toEqual(
        expect.objectContaining({ filename: 'backup_manual.sql' }),
      );
    });

    it('should default to weekly if type is omitted', async () => {
      const mockReq = { user: { sub: 'admin-uuid', username: 'admin' } };
      await controller.createBackup(mockReq, {});
      expect(service.triggerManualBackup).toHaveBeenCalledWith('weekly');
    });
  });

  describe('restoreBackup', () => {
    it('should call restoreBackup and log event', async () => {
      const mockReq = { user: { sub: 'admin-uuid', username: 'admin' } };
      const result = await controller.restoreBackup(mockReq, {
        filename: 'backup1.sql',
      });
      expect(service.restoreBackup).toHaveBeenCalledWith(
        'backup1.sql',
        'admin-uuid',
        'full',
      );
      expect(auditService.logEvent).toHaveBeenCalledWith(
        'DATABASE_RESTORED',
        'admin-uuid',
        expect.objectContaining({ filename: 'backup1.sql' }),
        expect.any(String),
        expect.any(String),
        expect.any(String),
      );
      expect(result.success).toBe(true);
    });
  });
});
