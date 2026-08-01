import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from './config.service';
import { PrismaService } from '../prisma/prisma.service';

describe('ConfigService', () => {
  let service: ConfigService;
  let prisma: PrismaService;

  const mockPrismaService = {
    systemConfig: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConfigService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<ConfigService>(ConfigService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('onModuleInit', () => {
    it('should call ensureConfig to seed dynamic configurations', async () => {
      mockPrismaService.systemConfig.findFirst.mockResolvedValue({
        id: 'config-1',
        configKey: 'ris_enabled',
        configValue: 'true',
      });
      await service.onModuleInit();
      expect(prisma.systemConfig.findFirst).toHaveBeenCalled();
    });
  });

  describe('get', () => {
    it('should return config value if key exists', async () => {
      mockPrismaService.systemConfig.findFirst.mockResolvedValue({
        id: 'config-1',
        configKey: 'ris_enabled',
        configValue: 'true',
      });
      const result = await service.get('ris_enabled');
      expect(result).toBe('true');
    });

    it('should return empty string if key does not exist', async () => {
      mockPrismaService.systemConfig.findFirst.mockResolvedValue(null);
      const result = await service.get('hl7_enabled');
      expect(result).toBe('');
    });
  });

  describe('getBoolean', () => {
    it('should return true for value "true"', async () => {
      mockPrismaService.systemConfig.findFirst.mockResolvedValue({
        id: 'config-1',
        configKey: 'ris_enabled',
        configValue: 'true',
      });
      const result = await service.getBoolean('ris_enabled');
      expect(result).toBe(true);
    });

    it('should return false for other values', async () => {
      mockPrismaService.systemConfig.findFirst.mockResolvedValue({
        id: 'config-1',
        configKey: 'ris_enabled',
        configValue: 'false',
      });
      const result = await service.getBoolean('ris_enabled');
      expect(result).toBe(false);
    });
  });

  describe('set', () => {
    it('should update value if config key already exists', async () => {
      mockPrismaService.systemConfig.findFirst.mockResolvedValue({
        id: 'config-1',
        configKey: 'ris_enabled',
        configValue: 'true',
      });
      mockPrismaService.systemConfig.update.mockResolvedValue({
        id: 'config-1',
        configKey: 'ris_enabled',
        configValue: 'false',
      });
      await service.set('ris_enabled', 'false');
      expect(prisma.systemConfig.update).toHaveBeenCalled();
    });

    it('should create new config if key does not exist', async () => {
      mockPrismaService.systemConfig.findFirst.mockResolvedValue(null);
      mockPrismaService.systemConfig.create.mockResolvedValue({
        id: 'config-new',
        configKey: 'new_key',
        configValue: 'val',
      });
      await service.set('new_key', 'val');
      expect(prisma.systemConfig.create).toHaveBeenCalled();
    });
  });

  describe('getAll', () => {
    it('should return a key-value record of configs in various cases', async () => {
      mockPrismaService.systemConfig.findMany.mockResolvedValue([
        { configKey: 'ris_enabled', configValue: 'true' },
      ]);
      const result = await service.getAll();
      expect(result).toEqual({
        ris_enabled: 'true',
        RIS_ENABLED: 'true',
      });
    });
  });
});
