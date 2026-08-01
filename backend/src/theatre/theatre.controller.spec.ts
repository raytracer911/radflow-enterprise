import { Test, TestingModule } from '@nestjs/testing';
import { TheatreController } from './theatre.controller';
import { TheatreService } from './theatre.service';

describe('TheatreController', () => {
  let controller: TheatreController;
  let service: TheatreService;

  const mockTheatreService = {
    findAll: jest.fn(),
    getAlertLogs: jest.fn(),
    findSchedule: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    cancelCase: jest.fn(),
    createCArmRequest: jest.fn(),
    updateCArmStatus: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TheatreController],
      providers: [
        {
          provide: TheatreService,
          useValue: mockTheatreService,
        },
      ],
    }).compile();

    controller = module.get<TheatreController>(TheatreController);
    service = module.get<TheatreService>(TheatreService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should invoke findAll service', async () => {
      mockTheatreService.findAll.mockResolvedValue([]);
      const result = await controller.findAll();
      expect(result).toEqual([]);
      expect(service.findAll).toHaveBeenCalled();
    });
  });

  describe('getAlertLogs', () => {
    it('should invoke getAlertLogs service', async () => {
      mockTheatreService.getAlertLogs.mockResolvedValue(['alert-log']);
      const result = await controller.getAlertLogs();
      expect(result).toEqual(['alert-log']);
      expect(service.getAlertLogs).toHaveBeenCalled();
    });
  });

  describe('getSchedule', () => {
    it('should invoke findSchedule service', async () => {
      mockTheatreService.findSchedule.mockResolvedValue([]);
      const result = await controller.getSchedule();
      expect(result).toEqual([]);
      expect(service.findSchedule).toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('should invoke create service', async () => {
      const mockReq = { user: { sub: 'admin-uuid' } };
      const dto = {
        procedureName: 'Appendectomy',
        theatreRoom: 'OR-1',
        scheduledDatetime: '2026-06-15T09:00:00Z',
        patientId: 'PAT-1',
        modality: 'XR',
        durationMinutes: 60,
        cArmRequired: false,
      };
      mockTheatreService.create.mockResolvedValue({ id: 'req-uuid', ...dto });

      const result = await controller.create(mockReq, dto);
      expect(result).toEqual({ id: 'req-uuid', ...dto });
      expect(service.create).toHaveBeenCalledWith({
        ...dto,
        requestingUserId: 'admin-uuid',
      });
    });
  });

  describe('update', () => {
    it('should invoke update service', async () => {
      const mockReq = { user: { sub: 'admin-uuid' } };
      const dto = {
        procedureName: 'Laparoscopic Cholecystectomy',
        theatreRoom: 'OR-2',
      };
      mockTheatreService.update.mockResolvedValue({ id: 'req-uuid', ...dto });

      const result = await controller.update(mockReq, 'req-uuid', dto);
      expect(result).toEqual({ id: 'req-uuid', ...dto });
      expect(service.update).toHaveBeenCalledWith(
        'req-uuid',
        dto,
        'admin-uuid',
      );
    });
  });

  describe('cancel', () => {
    it('should invoke cancelCase service', async () => {
      const mockReq = { user: { sub: 'admin-uuid' } };
      mockTheatreService.cancelCase.mockResolvedValue({
        id: 'req-uuid',
        status: 'Cancelled',
      });

      const result = await controller.cancel(mockReq, 'req-uuid');
      expect(result).toEqual({ id: 'req-uuid', status: 'Cancelled' });
      expect(service.cancelCase).toHaveBeenCalledWith('req-uuid', 'admin-uuid');
    });
  });

  describe('createCArmRequest', () => {
    it('should invoke createCArmRequest service', async () => {
      const dto = {
        theatreRoomId: 'OR-1',
        scheduledIncisionTime: '2026-06-15T09:30:00Z',
        qualificationLock: true,
      };
      mockTheatreService.createCArmRequest.mockResolvedValue({
        id: 'carm-uuid',
        ...dto,
      });

      const result = await controller.createCArmRequest('req-uuid', dto);
      expect(result).toEqual({ id: 'carm-uuid', ...dto });
      expect(service.createCArmRequest).toHaveBeenCalledWith('req-uuid', dto);
    });
  });

  describe('updateCArmStatus', () => {
    it('should invoke updateCArmStatus service', async () => {
      mockTheatreService.updateCArmStatus.mockResolvedValue({
        id: 'carm-uuid',
        status: 'Deployed',
      });

      const result = await controller.updateCArmStatus('carm-uuid', {
        status: 'Deployed',
      });
      expect(result).toEqual({ id: 'carm-uuid', status: 'Deployed' });
      expect(service.updateCArmStatus).toHaveBeenCalledWith(
        'carm-uuid',
        'Deployed',
      );
    });
  });
});
