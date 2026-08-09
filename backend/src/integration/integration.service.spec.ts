import { Test, TestingModule } from '@nestjs/testing';
import { IntegrationService } from './integration.service';
import { ConfigService } from '../config/config.service';
import { AppLogger } from '../logger/app-logger.service';

describe('IntegrationService', () => {
  let service: IntegrationService;
  let logger: AppLogger;

  const mockConfigService = {
    getBoolean: jest.fn(),
  };

  const mockAppLogger = {
    integration: jest.fn(),
    warn: jest.fn(),
    critical: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IntegrationService,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: AppLogger, useValue: mockAppLogger },
      ],
    }).compile();

    service = module.get<IntegrationService>(IntegrationService);
    logger = module.get<AppLogger>(AppLogger);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('syncWithRIS', () => {
    it('bypasses external sync when RIS is disabled (standalone fallback)', async () => {
      mockConfigService.getBoolean.mockResolvedValue(false);
      await service.syncWithRIS('emergency', { id: 'req-1', patientId: 'P-1' });
      expect(logger.integration).toHaveBeenCalledWith(
        expect.stringContaining('RIS integration disabled'),
        expect.any(String),
        expect.any(Object),
      );
    });

    it('reports honestly that no outbound connector is configured when RIS is enabled', async () => {
      mockConfigService.getBoolean.mockResolvedValue(true);
      await service.syncWithRIS('emergency', { id: 'req-1', patientId: 'P-1' });
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('no outbound connector is configured'),
        expect.any(String),
      );
      // It must not claim a dispatch happened.
      expect(logger.integration).not.toHaveBeenCalledWith(
        expect.stringContaining('Dispatched'),
        expect.anything(),
        expect.anything(),
      );
    });

    it('never throws to the clinical caller, even if the config lookup fails', async () => {
      mockConfigService.getBoolean.mockRejectedValue(new Error('db down'));
      await expect(
        service.syncWithRIS('emergency', { id: 'req-1', patientId: 'P-1' }),
      ).resolves.toBeUndefined();
      expect(logger.critical).toHaveBeenCalled();
    });
  });

  describe('dispatchHL7Event', () => {
    it('bypasses dispatch when HL7 is disabled', async () => {
      mockConfigService.getBoolean.mockResolvedValue(false);
      await service.dispatchHL7Event('ADT_A08', { payload: {} });
      expect(logger.integration).toHaveBeenCalledWith(
        expect.stringContaining('HL7 engine disabled'),
        expect.any(String),
        expect.any(Object),
      );
    });

    it('reports honestly that no outbound connector is configured when HL7 is enabled', async () => {
      mockConfigService.getBoolean.mockResolvedValue(true);
      await service.dispatchHL7Event('ADT_A08', { payload: {} });
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('no outbound connector is configured'),
        expect.any(String),
      );
      expect(logger.integration).not.toHaveBeenCalledWith(
        expect.stringContaining('MLLP ACK received'),
        expect.anything(),
        expect.anything(),
      );
    });

    it('never throws to the clinical caller, even if the config lookup fails', async () => {
      mockConfigService.getBoolean.mockRejectedValue(new Error('db down'));
      await expect(
        service.dispatchHL7Event('ADT_A08', { payload: {} }),
      ).resolves.toBeUndefined();
      expect(logger.critical).toHaveBeenCalled();
    });
  });
});
