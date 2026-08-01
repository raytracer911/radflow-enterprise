import { Test, TestingModule } from '@nestjs/testing';
import { AssignmentsService } from './assignments.service';
import { PrismaService } from '../prisma/prisma.service';
import { RouterService } from '../router/router.service';
import { AuditService } from '../audit/audit.service';
import { AppGateway } from '../websocket/app.gateway';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WorkflowService } from '../workflow/workflow.service';
import { NotificationService } from '../notification/notification.service';

describe('AssignmentsService', () => {
  let service: AssignmentsService;
  let prisma: PrismaService;
  let routerService: RouterService;
  let auditService: AuditService;
  let gateway: AppGateway;

  const mockPrismaService = {
    $transaction: jest.fn().mockImplementation((cb) => cb(mockPrismaService)),
    assignment: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    staff: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'staff-1',
        firstName: 'Jane',
        lastName: 'Doe',
        isActive: true,
        status: 'Active',
        availability: 'Available',
        staffQualifications: [
          { qualification: { name: 'C-ARM', code: 'C-ARM' } },
        ],
      }),
      update: jest.fn(),
    },
    theatreRequest: {
      update: jest.fn(),
      findUnique: jest.fn(),
    },
    emergencyRequest: {
      update: jest.fn(),
      findUnique: jest.fn(),
    },
    assignmentHistory: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
  };

  const mockRouterService = {
    assignRequest: jest.fn(),
    manualOverride: jest.fn(),
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({}),
  };

  const mockAppGateway = {
    broadcast: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AssignmentsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: RouterService, useValue: mockRouterService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: AppGateway, useValue: mockAppGateway },
        {
          provide: WorkflowService,
          useValue: {
            checkAssignmentTransition: jest.fn().mockResolvedValue(true),
            assignmentStateMachine: {
              transition: jest.fn().mockResolvedValue(true),
            },
          },
        },
        {
          provide: NotificationService,
          useValue: {
            sendNotification: jest.fn().mockResolvedValue(true),
            send: jest.fn().mockResolvedValue(true),
          },
        },
      ],
    }).compile();

    service = module.get<AssignmentsService>(AssignmentsService);
    prisma = module.get<PrismaService>(PrismaService);
    routerService = module.get<RouterService>(RouterService);
    auditService = module.get<AuditService>(AuditService);
    gateway = module.get<AppGateway>(AppGateway);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('createAssignment', () => {
    it('should create assignment and broadcast WS update', async () => {
      mockPrismaService.assignment.create.mockResolvedValue({
        id: 'assign-1',
        status: 'Assigned',
      });

      const result = await service.createAssignment('admin-uuid', {
        assignmentType: 'emergency',
        assignedStaffId: 'staff-1',
        priority: 'Medium',
        status: 'Assigned',
      });

      expect(prisma.assignment.create).toHaveBeenCalled();
      expect(prisma.staff.update).toHaveBeenCalledWith({
        where: { id: 'staff-1' },
        data: { availability: 'Busy' },
      });
      expect(result.id).toBe('assign-1');
    });
  });

  describe('autoAssign', () => {
    it('should call routerService.assignRequest', async () => {
      mockRouterService.assignRequest.mockResolvedValue({
        success: true,
        escalated: false,
      });
      const result: any = await service.autoAssign('admin-uuid', {
        requestId: 'req-1',
        requestType: 'emergency',
      });
      expect(routerService.assignRequest).toHaveBeenCalledWith(
        'req-1',
        'emergency',
        'admin-uuid',
      );
      expect(result.success).toBe(true);
    });

    it('should log AUTO_ASSIGN_FALLBACK if escalated', async () => {
      mockRouterService.assignRequest.mockResolvedValue({
        success: false,
        escalated: true,
      });
      const result: any = await service.autoAssign('admin-uuid', {
        requestId: 'req-1',
        requestType: 'emergency',
      });
      expect(mockAuditService.logEvent).toHaveBeenCalledWith(
        'AUTO_ASSIGN_FALLBACK',
        'admin-uuid',
        expect.any(Object),
        expect.any(String),
      );
      expect(result.escalated).toBe(true);
    });
  });

  describe('manualAssign', () => {
    it('should call routerService.manualOverride', async () => {
      mockRouterService.manualOverride.mockResolvedValue({ success: true });
      const result: any = await service.manualAssign('admin-uuid', {
        requestId: 'req-1',
        requestType: 'emergency',
        staffId: 'staff-1',
        reason: 'Coherence',
      });
      expect(routerService.manualOverride).toHaveBeenCalledWith(
        'req-1',
        'emergency',
        'staff-1',
        'admin-uuid',
        'Coherence',
      );
      expect(result.success).toBe(true);
    });
  });

  describe('reassign', () => {
    it('should throw BadRequestException if no reason provided', async () => {
      await expect(
        service.reassign('actor-1', 'assign-1', { reason: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if assignment does not exist', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue(null);
      await expect(
        service.reassign('actor-1', 'assign-1', { reason: 'some reason' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if assignment status is Completed or Cancelled', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue({
        id: 'assign-1',
        status: 'Completed',
      });
      await expect(
        service.reassign('actor-1', 'assign-1', { reason: 'reason' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should manually reassign to specified staff', async () => {
      const mockAssignment = {
        id: 'assign-1',
        status: 'Sent',
        assignedStaffId: 'old-staff',
        theatreRequest: { id: 't-req-1' },
      };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);
      mockPrismaService.assignment.update.mockResolvedValue({
        id: 'assign-1',
        assignedStaffId: 'new-staff',
        status: 'Sent',
      });

      const result: any = await service.reassign('actor-1', 'assign-1', {
        staffId: 'new-staff',
        reason: 'manual reassign',
      });

      expect(prisma.staff.update).toHaveBeenCalledWith({
        where: { id: 'old-staff' },
        data: { availability: 'Available' },
      });
      expect(prisma.staff.update).toHaveBeenCalledWith({
        where: { id: 'new-staff' },
        data: { availability: 'Busy' },
      });
      expect(prisma.assignment.update).toHaveBeenCalledWith({
        where: { id: 'assign-1' },
        data: {
          assignedStaffId: 'new-staff',
          status: 'Sent',
          reassignmentCount: { increment: 1 },
        },
      });
      expect(prisma.assignmentHistory.create).toHaveBeenCalled();
      expect(result.mode).toBe('MANUAL');
    });

    it('should auto-reassign if no staffId is provided', async () => {
      const mockAssignment = {
        id: 'assign-1',
        status: 'Sent',
        assignedStaffId: 'old-staff',
        emergencyRequest: { id: 'e-req-1' },
      };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);
      mockPrismaService.assignment.update.mockResolvedValue({
        id: 'assign-1',
        status: 'Cancelled',
      });
      mockRouterService.assignRequest.mockResolvedValue({
        success: true,
        assignment: { id: 'new-assign-2' },
      });

      const result: any = await service.reassign('actor-1', 'assign-1', {
        reason: 'auto reassign',
      });

      expect(prisma.staff.update).toHaveBeenCalledWith({
        where: { id: 'old-staff' },
        data: { availability: 'Available' },
      });
      expect(prisma.assignment.update).toHaveBeenCalledWith({
        where: { id: 'assign-1' },
        data: {
          status: 'Cancelled',
          reassignmentCount: { increment: 1 },
        },
      });
      expect(prisma.emergencyRequest.update).toHaveBeenCalledWith({
        where: { id: 'e-req-1' },
        data: { status: 'Pending', assignmentId: null },
      });
      expect(routerService.assignRequest).toHaveBeenCalledWith(
        'e-req-1',
        'emergency',
        'actor-1',
      );
      expect(result.assignment.id).toBe('new-assign-2');
    });
  });

  describe('cancel', () => {
    it('should throw BadRequestException if no reason provided', async () => {
      await expect(service.cancel('actor-1', 'assign-1', '')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw NotFoundException if assignment does not exist', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue(null);
      await expect(
        service.cancel('actor-1', 'assign-1', 'reason'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should return immediately if already Cancelled', async () => {
      const mockAssignment = { id: 'assign-1', status: 'Cancelled' };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);

      const result = await service.cancel('actor-1', 'assign-1', 'reason');
      expect(result).toEqual(mockAssignment);
      expect(prisma.assignment.update).not.toHaveBeenCalled();
    });

    it('should cancel the assignment, release clinician, and reset linked request', async () => {
      const mockAssignment = {
        id: 'assign-1',
        status: 'Sent',
        assignedStaffId: 'staff-1',
        theatreRequest: { id: 't-req-1' },
      };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);
      mockPrismaService.assignment.update.mockResolvedValue({
        id: 'assign-1',
        status: 'Cancelled',
      });

      const result = await service.cancel(
        'actor-1',
        'assign-1',
        'Administrative cancel',
      );

      expect(prisma.staff.update).toHaveBeenCalledWith({
        where: { id: 'staff-1' },
        data: { availability: 'Available' },
      });
      expect(prisma.theatreRequest.update).toHaveBeenCalledWith({
        where: { id: 't-req-1' },
        data: { status: 'Pending', assignmentId: null },
      });
      expect(prisma.assignmentHistory.create).toHaveBeenCalled();
      expect(result.status).toBe('Cancelled');
    });
  });

  describe('complete', () => {
    it('should throw NotFoundException if assignment does not exist', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue(null);
      await expect(service.complete('actor-1', 'assign-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return directly if already Completed', async () => {
      const mockAssignment = { id: 'assign-1', status: 'Completed' };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);

      const result = await service.complete('actor-1', 'assign-1');
      expect(result).toEqual(mockAssignment);
    });

    it('should complete the assignment, release clinician, and complete request', async () => {
      const mockAssignment = {
        id: 'assign-1',
        status: 'In Progress',
        assignedStaffId: 'staff-1',
        createdAt: new Date(Date.now() - 1000 * 60), // 1 min ago
        emergencyRequest: { id: 'e-req-1' },
      };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);
      mockPrismaService.assignment.update.mockResolvedValue({
        id: 'assign-1',
        status: 'Completed',
      });

      const result = await service.complete('actor-1', 'assign-1');

      expect(prisma.staff.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'staff-1' },
          data: expect.objectContaining({ availability: 'Available' }),
        }),
      );
      expect(prisma.emergencyRequest.update).toHaveBeenCalledWith({
        where: { id: 'e-req-1' },
        data: { status: 'Completed' },
      });
      expect(result.status).toBe('Completed');
    });
  });

  describe('accept', () => {
    it('should throw NotFoundException if assignment does not exist', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue(null);
      await expect(service.accept('actor-1', 'assign-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return directly if already Accepted', async () => {
      const mockAssignment = { id: 'assign-1', status: 'Accepted' };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);

      const result = await service.accept('actor-1', 'assign-1');
      expect(result).toEqual(mockAssignment);
    });

    it('should accept assignment and mark clinician Busy', async () => {
      const mockAssignment = {
        id: 'assign-1',
        status: 'Sent',
        assignedStaffId: 'staff-1',
        createdAt: new Date(),
        theatreRequest: { id: 't-req-1' },
      };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);
      mockPrismaService.assignment.update.mockResolvedValue({
        id: 'assign-1',
        status: 'Accepted',
      });

      const result = await service.accept('actor-1', 'assign-1');

      expect(prisma.staff.update).toHaveBeenCalledWith({
        where: { id: 'staff-1' },
        data: { availability: 'Busy' },
      });
      expect(prisma.theatreRequest.update).toHaveBeenCalledWith({
        where: { id: 't-req-1' },
        data: { status: 'Accepted' },
      });
      expect(result.status).toBe('Accepted');
    });
  });

  describe('start', () => {
    it('should throw NotFoundException if assignment does not exist', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue(null);
      await expect(service.start('actor-1', 'assign-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return directly if already In Progress', async () => {
      const mockAssignment = { id: 'assign-1', status: 'In Progress' };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);

      const result = await service.start('actor-1', 'assign-1');
      expect(result).toEqual(mockAssignment);
    });

    it('should throw BadRequestException if assignment status is not Accepted', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue({
        id: 'assign-1',
        status: 'Sent',
      });
      await expect(service.start('actor-1', 'assign-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should start assignment and set status In Progress', async () => {
      const mockAssignment = {
        id: 'assign-1',
        status: 'Accepted',
        emergencyRequest: { id: 'e-req-1' },
      };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);
      mockPrismaService.assignment.update.mockResolvedValue({
        id: 'assign-1',
        status: 'In Progress',
      });

      const result = await service.start('actor-1', 'assign-1');

      expect(prisma.emergencyRequest.update).toHaveBeenCalledWith({
        where: { id: 'e-req-1' },
        data: { status: 'In Progress' },
      });
      expect(result.status).toBe('In Progress');
    });
  });

  describe('reject', () => {
    it('should throw NotFoundException if assignment does not exist', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue(null);
      await expect(
        service.reject('actor-1', 'assign-1', 'Busy'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should return directly if already Rejected', async () => {
      const mockAssignment = { id: 'assign-1', status: 'Rejected' };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);

      const result = await service.reject('actor-1', 'assign-1', 'Busy');
      expect(result).toEqual(mockAssignment);
    });

    it('should reject assignment and re-trigger allocation engine', async () => {
      const mockAssignment = {
        id: 'assign-1',
        status: 'Sent',
        assignedStaffId: 'staff-1',
        emergencyRequest: { id: 'e-req-1' },
      };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);
      mockPrismaService.assignment.update.mockResolvedValue({
        id: 'assign-1',
        status: 'Rejected',
      });

      const result = await service.reject(
        'actor-1',
        'assign-1',
        'Emergency elsewhere',
      );

      expect(prisma.staff.update).toHaveBeenCalledWith({
        where: { id: 'staff-1' },
        data: { availability: 'Available' },
      });
      expect(prisma.emergencyRequest.update).toHaveBeenCalledWith({
        where: { id: 'e-req-1' },
        data: {
          status: 'Pending',
          assignmentId: null,
          isAcknowledged: false,
          acknowledgedAt: null,
        },
      });
      expect(routerService.assignRequest).toHaveBeenCalledWith(
        'e-req-1',
        'emergency',
        'actor-1',
      );
      expect(result.status).toBe('Rejected');
    });
  });

  describe('getHistory', () => {
    it('should retrieve history logs sorted asc', async () => {
      mockPrismaService.assignmentHistory.findMany.mockResolvedValue([
        { id: 'h-1' },
      ]);
      const result = await service.getHistory('assign-1');
      expect(prisma.assignmentHistory.findMany).toHaveBeenCalledWith({
        where: { assignmentId: 'assign-1' },
        include: expect.any(Object),
        orderBy: { changedAt: 'asc' },
      });
      expect(result).toEqual([{ id: 'h-1' }]);
    });
  });

  describe('forceAssign', () => {
    it('should throw BadRequestException if no reason provided', async () => {
      await expect(
        service.forceAssign('actor-1', 'assign-1', {
          staffId: 'staff-1',
          reason: '',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if assignment does not exist', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue(null);
      await expect(
        service.forceAssign('actor-1', 'assign-1', {
          staffId: 'staff-1',
          reason: 'reason',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException if staff profile does not exist', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue({
        id: 'assign-1',
      });
      mockPrismaService.staff.findUnique.mockResolvedValue(null);
      await expect(
        service.forceAssign('actor-1', 'assign-1', {
          staffId: 'invalid-staff',
          reason: 'reason',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should force re-allocation of clinician and update status', async () => {
      const mockAssignment = {
        id: 'assign-1',
        status: 'Sent',
        assignedStaffId: 'staff-old',
        theatreRequest: { id: 't-req-1' },
      };
      mockPrismaService.assignment.findUnique.mockResolvedValue(mockAssignment);
      mockPrismaService.staff.findUnique.mockResolvedValue({ id: 'staff-new' });
      mockPrismaService.assignment.update.mockResolvedValue({
        id: 'assign-1',
        status: 'Sent',
        assignedStaffId: 'staff-new',
      });

      const result = await service.forceAssign('actor-1', 'assign-1', {
        staffId: 'staff-new',
        reason: 'Override request',
      });

      expect(prisma.staff.update).toHaveBeenCalledWith({
        where: { id: 'staff-old' },
        data: { availability: 'Available' },
      });
      expect(prisma.staff.update).toHaveBeenCalledWith({
        where: { id: 'staff-new' },
        data: { availability: 'Busy' },
      });
      expect(prisma.assignment.update).toHaveBeenCalledWith({
        where: { id: 'assign-1' },
        data: { assignedStaffId: 'staff-new', status: 'Sent' },
      });
      expect(result.assignedStaffId).toBe('staff-new');
    });
  });

  describe('changePriority', () => {
    it('should throw BadRequestException if reason is missing', async () => {
      await expect(
        service.changePriority('actor-1', 'assign-1', {
          priority: 'High',
          reason: '',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if assignment does not exist', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue(null);
      await expect(
        service.changePriority('actor-1', 'assign-1', {
          priority: 'High',
          reason: 'ok',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if priority is invalid', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue({
        id: 'assign-1',
      });
      await expect(
        service.changePriority('actor-1', 'assign-1', {
          priority: 'INVALID_PRIO',
          reason: 'ok',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should normalize and update priority', async () => {
      mockPrismaService.assignment.findUnique.mockResolvedValue({
        id: 'assign-1',
        priority: 'Urgent',
        status: 'Sent',
      });
      mockPrismaService.assignment.update.mockResolvedValue({
        id: 'assign-1',
        priority: 'Critical',
      });

      const result = await service.changePriority('actor-1', 'assign-1', {
        priority: 'critical',
        reason: 'High priority upgrade',
      });

      expect(prisma.assignment.update).toHaveBeenCalledWith({
        where: { id: 'assign-1' },
        data: { priority: 'Critical' },
      });
      expect(result.priority).toBe('Critical');
    });
  });
});
