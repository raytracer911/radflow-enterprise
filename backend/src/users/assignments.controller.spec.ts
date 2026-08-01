import { Test, TestingModule } from '@nestjs/testing';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';

describe('AssignmentsController', () => {
  let controller: AssignmentsController;
  let service: AssignmentsService;

  const mockAssignmentsService = {
    createAssignment: jest.fn(),
    autoAssign: jest.fn(),
    manualAssign: jest.fn(),
    reassign: jest.fn(),
    cancel: jest.fn(),
    complete: jest.fn(),
    accept: jest.fn(),
    reject: jest.fn(),
    getHistory: jest.fn(),
    forceAssign: jest.fn(),
    changePriority: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AssignmentsController],
      providers: [
        {
          provide: AssignmentsService,
          useValue: mockAssignmentsService,
        },
      ],
    }).compile();

    controller = module.get<AssignmentsController>(AssignmentsController);
    service = module.get<AssignmentsService>(AssignmentsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it('should invoke createAssignment service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const dto = {
        assignmentType: 'MANUAL',
        priority: 'Routine',
        status: 'Assigned',
        assignedStaffId: 'staff-uuid',
      };
      mockAssignmentsService.createAssignment.mockResolvedValue({
        id: 'assignment-uuid',
        ...dto,
      });

      const result = await controller.create(mockReq, dto);
      expect(result).toEqual({ id: 'assignment-uuid', ...dto });
      expect(service.createAssignment).toHaveBeenCalledWith(
        'supervisor-uuid',
        dto,
      );
    });
  });

  describe('autoAssign', () => {
    it('should invoke autoAssign service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const dto = { requestId: 'req-uuid', requestType: 'emergency' as const };
      const mockResult = { assignment: { id: 'assignment-uuid' } };
      mockAssignmentsService.autoAssign.mockResolvedValue(mockResult);

      const result = await controller.autoAssign(mockReq, dto);
      expect(result).toEqual(mockResult);
      expect(service.autoAssign).toHaveBeenCalledWith('supervisor-uuid', dto);
    });
  });

  describe('manualAssign', () => {
    it('should invoke manualAssign service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const dto = {
        requestId: 'req-uuid',
        requestType: 'theatre' as const,
        staffId: 'staff-uuid',
        reason: 'Urgent overlap',
      };
      const mockResult = { assignment: { id: 'assignment-uuid' } };
      mockAssignmentsService.manualAssign.mockResolvedValue(mockResult);

      const result = await controller.manualAssign(mockReq, dto);
      expect(result).toEqual(mockResult);
      expect(service.manualAssign).toHaveBeenCalledWith('supervisor-uuid', dto);
    });
  });

  describe('reassign', () => {
    it('should invoke reassign service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const dto = { staffId: 'new-staff-uuid', reason: 'Shift ended' };
      mockAssignmentsService.reassign.mockResolvedValue({
        id: 'assignment-uuid',
        assignedStaffId: 'new-staff-uuid',
      });

      const result = await controller.reassign(mockReq, 'assignment-uuid', dto);
      expect(result).toEqual({
        id: 'assignment-uuid',
        assignedStaffId: 'new-staff-uuid',
      });
      expect(service.reassign).toHaveBeenCalledWith(
        'supervisor-uuid',
        'assignment-uuid',
        dto,
      );
    });
  });

  describe('cancel', () => {
    it('should invoke cancel service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const dto = { reason: 'No longer needed' };
      mockAssignmentsService.cancel.mockResolvedValue({
        id: 'assignment-uuid',
        status: 'Cancelled',
      });

      const result = await controller.cancel(mockReq, 'assignment-uuid', dto);
      expect(result).toEqual({ id: 'assignment-uuid', status: 'Cancelled' });
      expect(service.cancel).toHaveBeenCalledWith(
        'supervisor-uuid',
        'assignment-uuid',
        'No longer needed',
      );
    });
  });

  describe('forceAssign', () => {
    it('should invoke forceAssign service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const dto = { staffId: 'staff-uuid', reason: 'Forced by admin' };
      mockAssignmentsService.forceAssign.mockResolvedValue({
        id: 'assignment-uuid',
        assignedStaffId: 'staff-uuid',
        status: 'Sent',
      });

      const result = await controller.forceAssign(
        mockReq,
        'assignment-uuid',
        dto,
      );
      expect(result).toEqual({
        id: 'assignment-uuid',
        assignedStaffId: 'staff-uuid',
        status: 'Sent',
      });
      expect(service.forceAssign).toHaveBeenCalledWith(
        'supervisor-uuid',
        'assignment-uuid',
        dto,
      );
    });
  });

  describe('changePriority', () => {
    it('should invoke changePriority service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const dto = { priority: 'CRITICAL', reason: 'Priority escalation' };
      mockAssignmentsService.changePriority.mockResolvedValue({
        id: 'assignment-uuid',
        priority: 'Critical',
      });

      const result = await controller.changePriority(
        mockReq,
        'assignment-uuid',
        dto,
      );
      expect(result).toEqual({ id: 'assignment-uuid', priority: 'Critical' });
      expect(service.changePriority).toHaveBeenCalledWith(
        'supervisor-uuid',
        'assignment-uuid',
        dto,
      );
    });
  });

  describe('complete', () => {
    it('should invoke complete service', async () => {
      const mockReq = { user: { sub: 'supervisor-uuid' } };
      mockAssignmentsService.complete.mockResolvedValue({
        id: 'assignment-uuid',
        status: 'Completed',
      });

      const result = await controller.complete(mockReq, 'assignment-uuid');
      expect(result).toEqual({ id: 'assignment-uuid', status: 'Completed' });
      expect(service.complete).toHaveBeenCalledWith(
        'supervisor-uuid',
        'assignment-uuid',
      );
    });
  });

  describe('accept', () => {
    it('should invoke accept service', async () => {
      const mockReq = { user: { sub: 'clinician-uuid' } };
      mockAssignmentsService.accept.mockResolvedValue({
        id: 'assignment-uuid',
        status: 'Processing',
      });

      const result = await controller.accept(mockReq, 'assignment-uuid');
      expect(result).toEqual({ id: 'assignment-uuid', status: 'Processing' });
      expect(service.accept).toHaveBeenCalledWith(
        'clinician-uuid',
        'assignment-uuid',
      );
    });
  });

  describe('reject', () => {
    it('should invoke reject service', async () => {
      const mockReq = { user: { sub: 'clinician-uuid' } };
      const dto = { reason: 'No equipment available' };
      mockAssignmentsService.reject.mockResolvedValue({
        id: 'assignment-uuid',
        status: 'Rejected',
      });

      const result = await controller.reject(mockReq, 'assignment-uuid', dto);
      expect(result).toEqual({ id: 'assignment-uuid', status: 'Rejected' });
      expect(service.reject).toHaveBeenCalledWith(
        'clinician-uuid',
        'assignment-uuid',
        'No equipment available',
      );
    });
  });

  describe('getHistory', () => {
    it('should invoke getHistory service', async () => {
      const mockHistory = [
        {
          id: 'hist-uuid',
          assignmentId: 'assignment-uuid',
          oldStatus: 'Assigned',
          newStatus: 'Processing',
        },
      ];
      mockAssignmentsService.getHistory.mockResolvedValue(mockHistory);

      const result = await controller.getHistory('assignment-uuid');
      expect(result).toEqual(mockHistory);
      expect(service.getHistory).toHaveBeenCalledWith('assignment-uuid');
    });
  });
});
