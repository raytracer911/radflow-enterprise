import { Test, TestingModule } from '@nestjs/testing';
import { EmergencyController } from './emergency.controller';
import { EmergencyService } from './emergency.service';

describe('EmergencyController', () => {
  let controller: EmergencyController;
  let service: EmergencyService;

  const mockEmergencyService = {
    findAllUnclosed: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    acknowledge: jest.fn(),
    complete: jest.fn(),
    escalate: jest.fn(),
    close: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [EmergencyController],
      providers: [
        {
          provide: EmergencyService,
          useValue: mockEmergencyService,
        },
      ],
    }).compile();

    controller = module.get<EmergencyController>(EmergencyController);
    service = module.get<EmergencyService>(EmergencyService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should invoke findAllUnclosed service', async () => {
      const mockResult = {
        requests: [],
        meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
      };
      mockEmergencyService.findAllUnclosed.mockResolvedValue(mockResult);

      const result = await controller.findAll({ page: 1, limit: 20 });
      expect(result).toEqual(mockResult);
      expect(service.findAllUnclosed).toHaveBeenCalledWith(1, 20);
    });
  });

  describe('findOne', () => {
    it('should invoke findOne service', async () => {
      mockEmergencyService.findOne.mockResolvedValue({
        id: 'emergency-uuid',
        patientIdentifier: 'PAT-1',
      });

      const result = await controller.findOne('emergency-uuid');
      expect(result).toEqual({
        id: 'emergency-uuid',
        patientIdentifier: 'PAT-1',
      });
      expect(service.findOne).toHaveBeenCalledWith('emergency-uuid');
    });
  });

  describe('create', () => {
    it('should invoke create service', async () => {
      const mockReq = { user: { sub: 'requestor-uuid' } };
      const dto = {
        patientIdentifier: 'PAT-1',
        location: 'ED',
        requestType: 'Trauma Evaluation',
        priority: 'Critical' as const,
        requestedModality: 'CT',
        urgencyLevel: 'Critical',
        modality: 'CT',
        triagePriority: 1,
      };
      mockEmergencyService.create.mockResolvedValue({
        id: 'emergency-uuid',
        ...dto,
      });

      const result = await controller.create(mockReq, dto);
      expect(result).toEqual({ id: 'emergency-uuid', ...dto });
      expect(service.create).toHaveBeenCalledWith({
        ...dto,
        requestingUserId: 'requestor-uuid',
      });
    });
  });

  describe('acknowledge', () => {
    it('should invoke acknowledge service', async () => {
      mockEmergencyService.acknowledge.mockResolvedValue({
        id: 'emergency-uuid',
        isAcknowledged: true,
      });

      const result = await controller.acknowledge('emergency-uuid');
      expect(result).toEqual({ id: 'emergency-uuid', isAcknowledged: true });
      expect(service.acknowledge).toHaveBeenCalledWith('emergency-uuid');
    });
  });

  describe('completeLegacy', () => {
    it('should invoke complete service', async () => {
      mockEmergencyService.complete.mockResolvedValue({
        id: 'emergency-uuid',
        status: 'Completed',
      });

      const result = await controller.completeLegacy('emergency-uuid');
      expect(result).toEqual({ id: 'emergency-uuid', status: 'Completed' });
      expect(service.complete).toHaveBeenCalledWith('emergency-uuid');
    });
  });

  describe('escalate', () => {
    it('should invoke escalate service', async () => {
      const mockReq = { user: { sub: 'admin-uuid' } };
      mockEmergencyService.escalate.mockResolvedValue({
        id: 'emergency-uuid',
        status: 'Escalated',
      });

      const result = await controller.escalate(mockReq, 'emergency-uuid');
      expect(result).toEqual({ id: 'emergency-uuid', status: 'Escalated' });
      expect(service.escalate).toHaveBeenCalledWith(
        'emergency-uuid',
        'admin-uuid',
      );
    });
  });

  describe('close', () => {
    it('should invoke close service', async () => {
      const mockReq = { user: { sub: 'admin-uuid' } };
      mockEmergencyService.close.mockResolvedValue({
        id: 'emergency-uuid',
        status: 'Closed',
      });

      const result = await controller.close(mockReq, 'emergency-uuid');
      expect(result).toEqual({ id: 'emergency-uuid', status: 'Closed' });
      expect(service.close).toHaveBeenCalledWith(
        'emergency-uuid',
        'admin-uuid',
      );
    });
  });
});
