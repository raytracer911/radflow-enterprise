import { Test, TestingModule } from '@nestjs/testing';
import { ConfigController } from './config.controller';
import { ConfigService } from './config.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

describe('ConfigController', () => {
  let controller: ConfigController;
  let service: ConfigService;
  let auditService: AuditService;

  const mockConfigService = {
    getAll: jest.fn(),
    set: jest.fn(),
    get: jest.fn(),
  };

  const mockPrismaService = {
    staff: { count: jest.fn().mockResolvedValue(1) },
    shift: { count: jest.fn().mockResolvedValue(2) },
    emergencyRequest: { count: jest.fn().mockResolvedValue(3) },
    theatreRequest: { count: jest.fn().mockResolvedValue(4) },
    auditLog: { create: jest.fn() },
  };

  const mockAuditService = {
    logEvent: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockConfigService.get.mockResolvedValue('true');

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ConfigController],
      providers: [
        { provide: ConfigService, useValue: mockConfigService },
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    controller = module.get<ConfigController>(ConfigController);
    service = module.get<ConfigService>(ConfigService);
    auditService = module.get<AuditService>(AuditService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getConfig', () => {
    it('should return active global configs', async () => {
      mockConfigService.getAll.mockResolvedValue({ key: 'val' });
      const result = await controller.getConfig();
      expect(result).toEqual({ key: 'val' });
      expect(service.getAll).toHaveBeenCalled();
    });
  });

  describe('toggleRis', () => {
    it('should update ris_enabled and log audit event', async () => {
      const mockReq = { user: { sub: 'admin-uuid', username: 'admin' } };
      mockConfigService.getAll.mockResolvedValue({ ris_enabled: 'true' });

      const result = await controller.toggleRis(mockReq, { enabled: true });
      expect(service.set).toHaveBeenCalledWith('ris_enabled', 'true');
      expect(auditService.logEvent).toHaveBeenCalledWith(
        'CONFIG_UPDATED',
        'admin-uuid',
        { key: 'ris_enabled', value: 'true' },
        expect.any(String),
        expect.any(String),
        expect.any(String),
        { key: 'ris_enabled', value: 'true' },
        { key: 'ris_enabled', value: 'true' },
      );
      expect(result).toEqual({ ris_enabled: 'true' });
    });
  });

  describe('toggleHl7', () => {
    it('should update hl7_enabled and log audit event', async () => {
      const mockReq = { user: { sub: 'admin-uuid', username: 'admin' } };
      mockConfigService.getAll.mockResolvedValue({ hl7_enabled: 'false' });

      const result = await controller.toggleHl7(mockReq, { enabled: false });
      expect(service.set).toHaveBeenCalledWith('hl7_enabled', 'false');
      expect(auditService.logEvent).toHaveBeenCalledWith(
        'CONFIG_UPDATED',
        'admin-uuid',
        { key: 'hl7_enabled', value: 'false' },
        expect.any(String),
        expect.any(String),
        expect.any(String),
        { key: 'hl7_enabled', value: 'true' },
        { key: 'hl7_enabled', value: 'false' },
      );
      expect(result).toEqual({ hl7_enabled: 'false' });
    });
  });

  describe('toggleEmergency', () => {
    it('should update emergency_workflow_enabled and log audit event', async () => {
      const mockReq = { user: { sub: 'admin-uuid', username: 'admin' } };
      mockConfigService.getAll.mockResolvedValue({
        emergency_workflow_enabled: 'true',
      });

      const result = await controller.toggleEmergency(mockReq, {
        enabled: true,
      });
      expect(service.set).toHaveBeenCalledWith(
        'emergency_workflow_enabled',
        'true',
      );
      expect(auditService.logEvent).toHaveBeenCalledWith(
        'CONFIG_UPDATED',
        'admin-uuid',
        { key: 'emergency_workflow_enabled', value: 'true' },
        expect.any(String),
        expect.any(String),
        expect.any(String),
        { key: 'emergency_workflow_enabled', value: 'true' },
        { key: 'emergency_workflow_enabled', value: 'true' },
      );
      expect(result).toEqual({ emergency_workflow_enabled: 'true' });
    });
  });

  describe('toggleTheatre', () => {
    it('should update theatre_workflow_enabled and log audit event', async () => {
      const mockReq = { user: { sub: 'admin-uuid', username: 'admin' } };
      mockConfigService.getAll.mockResolvedValue({
        theatre_workflow_enabled: 'true',
      });

      const result = await controller.toggleTheatre(mockReq, { enabled: true });
      expect(service.set).toHaveBeenCalledWith(
        'theatre_workflow_enabled',
        'true',
      );
      expect(auditService.logEvent).toHaveBeenCalledWith(
        'CONFIG_UPDATED',
        'admin-uuid',
        { key: 'theatre_workflow_enabled', value: 'true' },
        expect.any(String),
        expect.any(String),
        expect.any(String),
        { key: 'theatre_workflow_enabled', value: 'true' },
        { key: 'theatre_workflow_enabled', value: 'true' },
      );
      expect(result).toEqual({ theatre_workflow_enabled: 'true' });
    });
  });

  describe('updateKey', () => {
    it('should update key and log audit event', async () => {
      const mockReq = { user: { sub: 'admin-uuid', username: 'admin' } };
      mockConfigService.getAll.mockResolvedValue({ ESCALATION_MINUTES: '45' });

      const result = await controller.updateKey(mockReq, 'ESCALATION_MINUTES', {
        value: '45',
      });
      expect(service.set).toHaveBeenCalledWith('ESCALATION_MINUTES', '45');
      expect(auditService.logEvent).toHaveBeenCalledWith(
        'CONFIG_UPDATED',
        'admin-uuid',
        { key: 'ESCALATION_MINUTES', value: '45' },
        expect.any(String),
        expect.any(String),
        expect.any(String),
        { key: 'ESCALATION_MINUTES', value: 'true' },
        { key: 'ESCALATION_MINUTES', value: '45' },
      );
      expect(result).toEqual({ ESCALATION_MINUTES: '45' });
    });
  });
});
