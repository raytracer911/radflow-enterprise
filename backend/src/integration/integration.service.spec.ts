import { Test, TestingModule } from '@nestjs/testing';
import { IntegrationService } from './integration.service';
import { ConfigService } from '../config/config.service';
import { AppLogger } from '../logger/app-logger.service';
import { InternalServerErrorException } from '@nestjs/common';

describe('IntegrationService', () => {
  let service: IntegrationService;
  let configService: ConfigService;
  let logger: AppLogger;

  const mockConfigService = {
    getBoolean: jest.fn(),
  };

  const mockAppLogger = {
    integration: jest.fn(),
    critical: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IntegrationService,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: AppLogger, useValue: mockAppLogger },
      ],
    }).compile();

    service = module.get<IntegrationService>(IntegrationService);
    configService = module.get<ConfigService>(ConfigService);
    logger = module.get<AppLogger>(AppLogger);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('syncWithRIS', () => {
    it('should bypass external sync if RIS is disabled (standalone fallback)', async () => {
      mockConfigService.getBoolean.mockResolvedValue(false);
      await service.syncWithRIS('emergency', { id: 'req-1', patientId: 'P-1' });
      expect(logger.integration).toHaveBeenCalledWith(
        expect.stringContaining('RIS integration disabled'),
        expect.any(String),
        expect.any(Object),
      );
    });

    it("should execute successfully if RIS is enabled and random doesn't fail", async () => {
      mockConfigService.getBoolean.mockResolvedValue(true);
      jest.spyOn(Math, 'random').mockReturnValue(0.5); // bypass 10% fail
      await service.syncWithRIS('emergency', { id: 'req-1', patientId: 'P-1' });
      expect(logger.integration).toHaveBeenCalledWith(
        expect.stringContaining('Dispatched ADT^A08'),
        expect.any(String),
        expect.any(Object),
      );
    });

    it('should throw InternalServerErrorException if RIS is enabled and random triggers failure', async () => {
      mockConfigService.getBoolean.mockResolvedValue(true);
      jest.spyOn(Math, 'random').mockReturnValue(0.01); // trigger 10% fail
      await expect(
        service.syncWithRIS('emergency', { id: 'req-1', patientId: 'P-1' }),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('dispatchHL7Event', () => {
    it('should bypass dispatch if HL7 is disabled', async () => {
      mockConfigService.getBoolean.mockResolvedValue(false);
      await service.dispatchHL7Event('ADT_A08', { payload: {} });
      expect(logger.integration).toHaveBeenCalledWith(
        expect.stringContaining('HL7 engine disabled'),
        expect.any(String),
        expect.any(Object),
      );
    });

    it("should dispatch successfully if HL7 is enabled and random doesn't fail", async () => {
      mockConfigService.getBoolean.mockResolvedValue(true);
      jest.spyOn(Math, 'random').mockReturnValue(0.5);
      await service.dispatchHL7Event('ADT_A08', { payload: {} });
      expect(logger.integration).toHaveBeenCalledWith(
        expect.stringContaining('MLLP ACK received'),
        expect.any(String),
        expect.any(Object),
      );
    });

    it('should throw InternalServerErrorException if HL7 is enabled and random triggers failure', async () => {
      mockConfigService.getBoolean.mockResolvedValue(true);
      jest.spyOn(Math, 'random').mockReturnValue(0.01);
      await expect(
        service.dispatchHL7Event('ADT_A08', { payload: {} }),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });
});
