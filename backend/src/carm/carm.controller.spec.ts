import { Test, TestingModule } from '@nestjs/testing';
import { CArmController } from './carm.controller';
import { CArmService } from './carm.service';

describe('CArmController', () => {
  let controller: CArmController;
  let service: CArmService;

  const mockCArmService = {
    create: jest.fn(),
    assign: jest.fn(),
    sendReminder: jest.fn(),
    complete: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CArmController],
      providers: [
        {
          provide: CArmService,
          useValue: mockCArmService,
        },
      ],
    }).compile();

    controller = module.get<CArmController>(CArmController);
    service = module.get<CArmService>(CArmService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it('should invoke create service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const dto = {
        theatreRequestId: 'theatre-uuid',
        scheduledDatetime: '2026-06-15T12:00:00Z',
        assignedStaffId: 'staff-uuid',
        qualificationLock: true,
      };
      mockCArmService.create.mockResolvedValue({ id: 'carm-uuid', ...dto });

      const result = await controller.create(mockReq, dto);
      expect(result).toEqual({ id: 'carm-uuid', ...dto });
      expect(service.create).toHaveBeenCalledWith('supervisor-uuid', dto);
    });
  });

  describe('assign', () => {
    it('should invoke assign service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const dto = { staffId: 'staff-uuid' };
      mockCArmService.assign.mockResolvedValue({
        id: 'carm-uuid',
        assignedStaffId: 'staff-uuid',
      });

      const result = await controller.assign(mockReq, 'carm-uuid', dto);
      expect(result).toEqual({
        id: 'carm-uuid',
        assignedStaffId: 'staff-uuid',
      });
      expect(service.assign).toHaveBeenCalledWith(
        'supervisor-uuid',
        'carm-uuid',
        dto,
      );
    });
  });

  describe('sendReminder', () => {
    it('should invoke sendReminder service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      mockCArmService.sendReminder.mockResolvedValue({
        id: 'carm-uuid',
        reminderSent: true,
      });

      const result = await controller.sendReminder(mockReq, 'carm-uuid');
      expect(result).toEqual({ id: 'carm-uuid', reminderSent: true });
      expect(service.sendReminder).toHaveBeenCalledWith(
        'supervisor-uuid',
        'carm-uuid',
      );
    });
  });

  describe('complete', () => {
    it('should invoke complete service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      mockCArmService.complete.mockResolvedValue({
        id: 'carm-uuid',
        status: 'Completed',
      });

      const result = await controller.complete(mockReq, 'carm-uuid');
      expect(result).toEqual({ id: 'carm-uuid', status: 'Completed' });
      expect(service.complete).toHaveBeenCalledWith(
        'supervisor-uuid',
        'carm-uuid',
      );
    });
  });
});
