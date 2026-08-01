import { Test, TestingModule } from '@nestjs/testing';
import { MigrationController } from './migration.controller';
import { MigrationService } from './migration.service';
import { PreUpgradeValidatorService } from './pre-upgrade-validator.service';
import { UnauthorizedException, BadRequestException } from '@nestjs/common';

describe('MigrationController', () => {
  let controller: MigrationController;
  let migrationService: MigrationService;
  let preUpgradeValidator: PreUpgradeValidatorService;

  const mockMigrationService = {
    getMigrationHistory: jest.fn(),
    executeMigration: jest.fn(),
    simulateRollbackRun: jest.fn(),
  };

  const mockPreUpgradeValidator = {
    runPreUpgradeChecks: jest.fn(),
    runSystemStateExport: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [MigrationController],
      providers: [
        { provide: MigrationService, useValue: mockMigrationService },
        {
          provide: PreUpgradeValidatorService,
          useValue: mockPreUpgradeValidator,
        },
      ],
    }).compile();

    controller = module.get<MigrationController>(MigrationController);
    migrationService = module.get<MigrationService>(MigrationService);
    preUpgradeValidator = module.get<PreUpgradeValidatorService>(
      PreUpgradeValidatorService,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getHistory', () => {
    it('should return migration history', async () => {
      mockMigrationService.getMigrationHistory.mockResolvedValue([
        { id: 'm-1' },
      ]);
      const result = await controller.getHistory();
      expect(migrationService.getMigrationHistory).toHaveBeenCalled();
      expect(result).toEqual([{ id: 'm-1' }]);
    });
  });

  describe('preCheck', () => {
    it('should return precheck status', async () => {
      mockPreUpgradeValidator.runPreUpgradeChecks.mockResolvedValue({
        canUpgrade: true,
      });
      const result = await controller.preCheck();
      expect(preUpgradeValidator.runPreUpgradeChecks).toHaveBeenCalled();
      expect(result).toEqual({ canUpgrade: true });
    });
  });

  describe('triggerExport', () => {
    it('should trigger system state export', async () => {
      mockPreUpgradeValidator.runSystemStateExport.mockResolvedValue({
        exported: true,
      });
      const result = await controller.triggerExport();
      expect(preUpgradeValidator.runSystemStateExport).toHaveBeenCalled();
      expect(result).toEqual({ exported: true });
    });
  });

  describe('runUpgrade', () => {
    it('should throw UnauthorizedException if actorId missing', async () => {
      const mockReq = { user: null };
      await expect(
        controller.runUpgrade(mockReq, { version: 'v1.5' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw BadRequestException if prechecks fail', async () => {
      const mockReq = { user: { sub: 'admin-uuid' } };
      mockPreUpgradeValidator.runPreUpgradeChecks.mockResolvedValue({
        canUpgrade: false,
      });

      await expect(
        controller.runUpgrade(mockReq, { version: 'v1.5' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should execute migration if prechecks and state export succeed', async () => {
      const mockReq = {
        user: { sub: 'admin-uuid' },
        ip: '127.0.0.1',
        headers: {},
      };
      mockPreUpgradeValidator.runPreUpgradeChecks.mockResolvedValue({
        canUpgrade: true,
      });
      mockPreUpgradeValidator.runSystemStateExport.mockResolvedValue({
        exported: true,
      });
      mockMigrationService.executeMigration.mockResolvedValue({
        success: true,
      });

      const result = await controller.runUpgrade(mockReq, { version: 'v1.5' });

      expect(preUpgradeValidator.runPreUpgradeChecks).toHaveBeenCalled();
      expect(preUpgradeValidator.runSystemStateExport).toHaveBeenCalled();
      expect(migrationService.executeMigration).toHaveBeenCalledWith(
        'v1.5',
        'admin-uuid',
        '127.0.0.1',
        '',
      );
      expect(result).toEqual({ success: true });
    });
  });

  describe('simulateRollback', () => {
    it('should throw UnauthorizedException if actorId missing', async () => {
      const mockReq = { user: null };
      await expect(controller.simulateRollback(mockReq)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should run simulation rollback successfully', async () => {
      const mockReq = {
        user: { sub: 'admin-uuid' },
        ip: '127.0.0.1',
        headers: { 'x-device-id': 'dev-1' },
      };
      mockMigrationService.simulateRollbackRun.mockResolvedValue({
        rolledBack: true,
      });

      const result = await controller.simulateRollback(mockReq);

      expect(migrationService.simulateRollbackRun).toHaveBeenCalledWith(
        'admin-uuid',
        '127.0.0.1',
        'dev-1',
      );
      expect(result).toEqual({ rolledBack: true });
    });
  });
});
