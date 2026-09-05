import { Test, TestingModule } from '@nestjs/testing';
import { LeaveService } from './leave.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationService } from '../notification/notification.service';
import { AppGateway } from '../websocket/app.gateway';
import {
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

describe('LeaveService', () => {
  let service: LeaveService;
  let prisma: PrismaService;

  const mockPrismaService = {
    $transaction: jest.fn().mockImplementation((cb) => cb(mockPrismaService)),
    user: {
      findUnique: jest.fn(),
    },
    staff: {
      findUnique: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    leaveType: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    leaveRequest: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    staffShift: {
      findFirst: jest.fn(),
    },
    systemConfig: {
      findFirst: jest.fn(),
    },
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue(null),
  };

  const mockNotificationService = {
    sendLeaveNotification: jest.fn().mockResolvedValue(null),
    queueAlert: jest.fn().mockResolvedValue(null),
  };

  const mockGateway = {
    server: { emit: jest.fn() },
    broadcast: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeaveService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: AppGateway, useValue: mockGateway },
      ],
    }).compile();

    service = module.get<LeaveService>(LeaveService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  describe('create', () => {
    it('should create a leave request with Submitted status', async () => {
      const mockStaff = {
        id: 'staff-uuid',
        firstName: 'John',
        lastName: 'Doe',
      };
      const mockLeaveType = { id: 'leave-type-uuid', name: 'Annual Leave' };
      const mockLeaveRequest = {
        id: 'leave-uuid',
        staffId: 'staff-uuid',
        leaveTypeId: 'leave-type-uuid',
        startDate: new Date('2026-06-12'),
        endDate: new Date('2026-06-15'),
        reason: 'Vacation',
        status: 'Submitted',
        staff: mockStaff,
        leaveType: mockLeaveType,
      };

      mockPrismaService.staff.findUnique.mockResolvedValue(mockStaff);
      mockPrismaService.leaveType.findFirst.mockResolvedValue(mockLeaveType);
      mockPrismaService.leaveRequest.create.mockResolvedValue(mockLeaveRequest);

      const result = await service.create('actor-uuid', {
        staffId: 'staff-uuid',
        startDate: '2026-06-12',
        endDate: '2026-06-15',
        reason: 'Vacation',
      });

      expect(result.status).toBe('Submitted');
      expect(mockPrismaService.leaveRequest.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          status: 'Submitted',
        }),
        include: expect.any(Object),
      });
    });
  });

  describe('updateStatus', () => {
    it('should throw ForbiddenException if actor is not a supervisor or administrator', async () => {
      const mockLeave = {
        id: 'leave-uuid',
        status: 'Submitted',
        staffId: 'staff-uuid',
      };
      const mockUser = {
        id: 'user-uuid',
        role: { name: 'Radiographer' },
      };

      mockPrismaService.leaveRequest.findUnique.mockResolvedValue(mockLeave);
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      await expect(
        service.updateStatus('leave-uuid', 'Pending Review', 'user-uuid'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw BadRequestException if transition is invalid (Approved -> Pending Review)', async () => {
      const mockLeave = {
        id: 'leave-uuid',
        status: 'Approved',
        staffId: 'staff-uuid',
      };
      const mockUser = {
        id: 'user-uuid',
        role: { name: 'Supervisor' },
      };

      mockPrismaService.leaveRequest.findUnique.mockResolvedValue(mockLeave);
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      await expect(
        service.updateStatus('leave-uuid', 'Pending Review', 'user-uuid'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should transition to Pending Review successfully', async () => {
      const mockLeave = {
        id: 'leave-uuid',
        status: 'Submitted',
        staffId: 'staff-uuid',
        staff: { firstName: 'John', lastName: 'Doe' },
        leaveType: { name: 'Annual Leave' },
      };
      const mockUser = {
        id: 'user-uuid',
        role: { name: 'Supervisor' },
      };
      const updatedLeave = { ...mockLeave, status: 'Pending Review' };

      mockPrismaService.leaveRequest.findUnique.mockResolvedValue(mockLeave);
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.leaveRequest.update.mockResolvedValue(updatedLeave);

      const result = await service.updateStatus(
        'leave-uuid',
        'Pending Review',
        'user-uuid',
      );
      expect(result.status).toBe('Pending Review');
    });

    it('should block approval if there is an overlapping approved leave', async () => {
      const mockLeave = {
        id: 'leave-uuid',
        status: 'Pending Review',
        staffId: 'staff-uuid',
        startDate: new Date('2026-06-12'),
        endDate: new Date('2026-06-15'),
        staff: {
          id: 'staff-uuid',
          departmentId: 'dept-uuid',
          firstName: 'John',
          lastName: 'Doe',
        },
        leaveType: { name: 'Annual Leave' },
      };
      const mockUser = {
        id: 'user-uuid',
        role: { name: 'Supervisor' },
      };

      mockPrismaService.leaveRequest.findUnique.mockResolvedValue(mockLeave);
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.leaveRequest.findFirst.mockResolvedValue({
        id: 'other-leave-uuid',
      }); // Overlapping leave exists

      await expect(
        service.updateStatus('leave-uuid', 'Approved', 'user-uuid'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should block approval if there is a published shift conflict', async () => {
      const mockLeave = {
        id: 'leave-uuid',
        status: 'Pending Review',
        staffId: 'staff-uuid',
        startDate: new Date('2026-06-12'),
        endDate: new Date('2026-06-15'),
        staff: {
          id: 'staff-uuid',
          departmentId: 'dept-uuid',
          firstName: 'John',
          lastName: 'Doe',
        },
        leaveType: { name: 'Annual Leave' },
      };
      const mockUser = {
        id: 'user-uuid',
        role: { name: 'Supervisor' },
      };

      mockPrismaService.leaveRequest.findUnique.mockResolvedValue(mockLeave);
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.leaveRequest.findFirst.mockResolvedValue(null); // No overlapping leave
      mockPrismaService.staffShift.findFirst.mockResolvedValue({
        id: 'shift-uuid',
      }); // Shift conflict exists

      await expect(
        service.updateStatus('leave-uuid', 'Approved', 'user-uuid'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should block approval if coverage staffing baseline drops below minimum', async () => {
      const mockLeave = {
        id: 'leave-uuid',
        status: 'Pending Review',
        staffId: 'staff-uuid',
        startDate: new Date('2026-06-12'),
        endDate: new Date('2026-06-12'), // 1 day
        staff: {
          id: 'staff-uuid',
          departmentId: 'dept-uuid',
          firstName: 'John',
          lastName: 'Doe',
        },
        leaveType: { name: 'Annual Leave' },
      };
      const mockUser = {
        id: 'user-uuid',
        role: { name: 'Supervisor' },
      };

      mockPrismaService.leaveRequest.findUnique.mockResolvedValue(mockLeave);
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.leaveRequest.findFirst.mockResolvedValue(null); // No overlapping leave
      mockPrismaService.staffShift.findFirst.mockResolvedValue(null); // No shift conflict

      mockPrismaService.staff.count.mockResolvedValue(3); // Total staff in dept: 3
      mockPrismaService.leaveRequest.count.mockResolvedValue(2); // Already 2 staff on leave on that day. If this leave is approved, active staff drops to 0, which is < minStaff (2).
      mockPrismaService.systemConfig.findFirst.mockResolvedValue({
        configValue: '2',
      }); // minStaff = 2

      await expect(
        service.updateStatus('leave-uuid', 'Approved', 'user-uuid'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should approve leave successfully and flip availability to Off Duty', async () => {
      const mockLeave = {
        id: 'leave-uuid',
        status: 'Pending Review',
        staffId: 'staff-uuid',
        startDate: new Date('2026-06-12'),
        endDate: new Date('2026-06-12'),
        staff: {
          id: 'staff-uuid',
          departmentId: 'dept-uuid',
          firstName: 'John',
          lastName: 'Doe',
        },
        leaveType: { name: 'Annual Leave' },
      };
      const mockUser = {
        id: 'user-uuid',
        role: { name: 'Supervisor' },
      };
      const updatedLeave = { ...mockLeave, status: 'Approved' };

      mockPrismaService.leaveRequest.findUnique.mockResolvedValue(mockLeave);
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.leaveRequest.findFirst.mockResolvedValue(null); // No overlapping leave
      mockPrismaService.staffShift.findFirst.mockResolvedValue(null); // No shift conflict

      mockPrismaService.staff.count.mockResolvedValue(5); // Total staff: 5
      mockPrismaService.leaveRequest.count.mockResolvedValue(1); // 1 on leave, 5 - 1 - 1 = 3 >= 2
      mockPrismaService.systemConfig.findFirst.mockResolvedValue({
        configValue: '2',
      });
      mockPrismaService.leaveRequest.update.mockResolvedValue(updatedLeave);

      const result = await service.updateStatus(
        'leave-uuid',
        'Approved',
        'user-uuid',
      );
      expect(result.status).toBe('Approved');
      expect(mockPrismaService.staff.update).toHaveBeenCalledWith({
        where: { id: 'staff-uuid' },
        data: { availability: 'Off Duty' },
      });
    });
  });
});
