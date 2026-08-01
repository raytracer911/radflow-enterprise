import { Test, TestingModule } from '@nestjs/testing';
import { IntegrationsController } from './integrations.controller';
import { ConfigService } from '../config/config.service';
import { Hl7IntegrationService } from './hl7-integration.service';
import { PrismaService } from '../prisma/prisma.service';

describe('IntegrationsController', () => {
  let controller: IntegrationsController;
  let configService: ConfigService;
  let mockHl7Service: any;
  let mockPrisma: any;

  const mockConfigService = {
    getBoolean: jest.fn(),
  };

  const mockHl7IntegrationService = {
    processRawMessage: jest.fn(),
    getTelemetry: jest.fn().mockReturnValue({
      messagesReceived: 10,
      messagesProcessed: 8,
      failedMessages: 2,
      retryAttempts: 1,
      connectionStatus: 'Connected',
    }),
    retryFailedMessage: jest.fn().mockResolvedValue({ success: true }),
  };

  const mockPrismaService = {
    integrationErrorQueue: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'err-1', status: 'Pending_Review' }]),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [IntegrationsController],
      providers: [
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: Hl7IntegrationService,
          useValue: mockHl7IntegrationService,
        },
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    controller = module.get<IntegrationsController>(IntegrationsController);
    configService = module.get<ConfigService>(ConfigService);
    mockHl7Service = module.get<Hl7IntegrationService>(Hl7IntegrationService);
    mockPrisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('telemetry', () => {
    it('should return telemetry from Hl7IntegrationService', async () => {
      const result = await controller.getTelemetry();
      expect(result.messagesReceived).toBe(10);
      expect(mockHl7Service.getTelemetry).toHaveBeenCalled();
    });
  });

  describe('error-queue', () => {
    it('should query failed messages from error queue table', async () => {
      const result = await controller.getErrorQueue();
      expect(result[0].id).toBe('err-1');
      expect(mockPrisma.integrationErrorQueue.findMany).toHaveBeenCalled();
    });
  });

  describe('retry', () => {
    it('should trigger retry in Hl7IntegrationService', async () => {
      const result = await controller.retryMessage('err-1', {
        message: 'MSH...',
      });
      expect(result.success).toBe(true);
      expect(mockHl7Service.retryFailedMessage).toHaveBeenCalledWith(
        'err-1',
        'MSH...',
      );
    });
  });

  describe('getRisStatus', () => {
    it('should return connected status if ris_enabled is true', async () => {
      mockConfigService.getBoolean.mockResolvedValue(true);
      const result = await controller.getRisStatus();
      expect(result.status).toBe('Connected');
    });

    it('should return standalone status if ris_enabled is false', async () => {
      mockConfigService.getBoolean.mockResolvedValue(false);
      const result = await controller.getRisStatus();
      expect(result.status).toContain('Standalone');
    });
  });

  describe('syncRis', () => {
    it('should return success sync in standalone mode', async () => {
      mockConfigService.getBoolean.mockResolvedValue(false);
      const result = await controller.syncRis();
      expect(result.success).toBe(true);
      expect(result.message).toContain('Standalone');
    });
  });

  describe('getRisPatients', () => {
    it('should return mock patients', async () => {
      mockConfigService.getBoolean.mockResolvedValue(false);
      const result = await controller.getRisPatients();
      expect(result[0].patientId).toBe('STANDALONE-001');
    });
  });

  describe('getHl7Status', () => {
    it('should return active status if hl7_enabled is true', async () => {
      mockConfigService.getBoolean.mockResolvedValue(true);
      const result = await controller.getHl7Status();
      expect(result.status).toBe('Active');
    });
  });
});
