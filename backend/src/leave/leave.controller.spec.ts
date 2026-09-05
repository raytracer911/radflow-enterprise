import { Test, TestingModule } from '@nestjs/testing';
import { LeaveController } from './leave.controller';
import { LeaveService } from './leave.service';

describe('LeaveController', () => {
  let controller: LeaveController;
  let service: LeaveService;

  const mockLeaveService = {
    findAll: jest.fn(),
    getCalendar: jest.fn(),
    create: jest.fn(),
    updateStatus: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [LeaveController],
      providers: [
        {
          provide: LeaveService,
          useValue: mockLeaveService,
        },
      ],
    }).compile();

    controller = module.get<LeaveController>(LeaveController);
    service = module.get<LeaveService>(LeaveService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should return a paginated list of leave requests', async () => {
      const mockResult = {
        data: [{ id: 'leave-uuid', status: 'Pending' }],
        meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
      };
      mockLeaveService.findAll.mockResolvedValue(mockResult);

      const result = await controller.findAll({ page: 1, limit: 20 });
      expect(result).toEqual(mockResult);
      expect(service.findAll).toHaveBeenCalledWith(1, 20, { page: 1, limit: 20 });
    });
  });

  describe('getCalendar', () => {
    it('should return un-paginated approved leave calendar logs', async () => {
      const mockResult = [
        {
          id: 'leave-uuid',
          status: 'Approved',
          startDate: new Date('2026-06-11'),
        },
      ];
      mockLeaveService.getCalendar.mockResolvedValue(mockResult);

      const result = await controller.getCalendar({
        startDate: '2026-06-01',
        endDate: '2026-06-30',
      });
      expect(result).toEqual(mockResult);
      expect(service.getCalendar).toHaveBeenCalledWith({
        startDate: '2026-06-01',
        endDate: '2026-06-30',
      });
    });
  });

  describe('create', () => {
    it('should submit a new leave request', async () => {
      const mockLeave = {
        id: 'leave-uuid',
        staffId: 'staff-uuid',
        status: 'Pending',
      };
      mockLeaveService.create.mockResolvedValue(mockLeave);

      const mockReq = { user: { sub: 'user-uuid' } };
      const dto = {
        staffId: 'staff-uuid',
        startDate: '2026-06-12',
        endDate: '2026-06-15',
        reason: 'Vacation',
      };

      const result = await controller.create(mockReq, dto);
      expect(result).toEqual(mockLeave);
      expect(service.create).toHaveBeenCalledWith('user-uuid', {
        staffId: 'staff-uuid',
        userId: 'user-uuid',
        startDate: '2026-06-12',
        endDate: '2026-06-15',
        reason: 'Vacation',
        leaveTypeId: undefined,
      });
    });
  });

  describe('approve', () => {
    it('should approve a leave request', async () => {
      const mockLeave = { id: 'leave-uuid', status: 'Approved' };
      mockLeaveService.updateStatus.mockResolvedValue(mockLeave);

      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const result = await controller.approve('leave-uuid', mockReq);
      expect(result).toEqual(mockLeave);
      expect(service.updateStatus).toHaveBeenCalledWith(
        'leave-uuid',
        'Approved',
        'supervisor-uuid',
        undefined,
      );
    });
  });

  describe('reject', () => {
    it('should reject a leave request', async () => {
      const mockLeave = { id: 'leave-uuid', status: 'Rejected' };
      mockLeaveService.updateStatus.mockResolvedValue(mockLeave);

      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const result = await controller.reject('leave-uuid', mockReq);
      expect(result).toEqual(mockLeave);
      expect(service.updateStatus).toHaveBeenCalledWith(
        'leave-uuid',
        'Rejected',
        'supervisor-uuid',
        undefined,
      );
    });
  });
});
