import { Test, TestingModule } from '@nestjs/testing';
import { ShiftService } from './shift.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';

describe('ShiftService', () => {
  let service: ShiftService;
  let prisma: PrismaService;

  const mockPrismaService = {
    $transaction: jest.fn().mockImplementation((cb) => cb(mockPrismaService)),
    shiftTemplate: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    staffShift: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findFirst: jest.fn(),
    },
    staff: {
      findUnique: jest.fn(),
    },
    department: {
      findUnique: jest.fn(),
    },
    assignment: {
      findMany: jest.fn(),
      update: jest.fn(),
    },
    assignmentHistory: {
      create: jest.fn(),
    },
    leaveRequest: {
      findFirst: jest.fn(),
    },
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue(null),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ShiftService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<ShiftService>(ShiftService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('createTemplate', () => {
    it('should create a shift template with Ramadan and seasonal fields', async () => {
      mockPrismaService.shiftTemplate.findFirst.mockResolvedValue(null);

      const createdTemplate = {
        id: 'template-uuid',
        shiftName: 'Morning Shift',
        startTime: new Date('1970-01-01T07:00:00Z'),
        endTime: new Date('1970-01-01T15:00:00Z'),
        durationHours: 8.0,
        active: true,
        isSeasonal: true,
        isRamadan: false,
        departmentId: 'dept-uuid',
      };
      mockPrismaService.shiftTemplate.create.mockResolvedValue(createdTemplate);

      const result = await service.createTemplate('admin-uuid', {
        shiftName: 'Morning Shift',
        startTime: '07:00',
        endTime: '15:00',
        durationHours: 8.0,
        isSeasonal: true,
        isRamadan: false,
        departmentId: 'dept-uuid',
      });

      expect(result).toBeDefined();
      expect(result.id).toBe('template-uuid');
      expect(result.isSeasonal).toBe(true);
      expect(mockPrismaService.shiftTemplate.create).toHaveBeenCalledWith({
        data: {
          shiftName: 'Morning Shift',
          startTime: new Date('1970-01-01T07:00:00Z'),
          endTime: new Date('1970-01-01T15:00:00Z'),
          durationHours: 8.0,
          active: true,
          isSeasonal: true,
          isRamadan: false,
          departmentId: 'dept-uuid',
        },
      });
    });

    it('should throw ConflictException if template name exists', async () => {
      mockPrismaService.shiftTemplate.findFirst.mockResolvedValue({
        id: 'existing-uuid',
      });

      await expect(
        service.createTemplate('admin-uuid', {
          shiftName: 'Morning Shift',
          startTime: '07:00',
          endTime: '15:00',
          durationHours: 8.0,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('assignShift', () => {
    it('should assign a shift in Draft status by default', async () => {
      mockPrismaService.staff.findUnique.mockResolvedValue({
        id: 'staff-uuid',
      });
      mockPrismaService.shiftTemplate.findUnique.mockResolvedValue({
        id: 'template-uuid',
        isSeasonal: false,
        isRamadan: false,
        departmentId: null,
      });
      mockPrismaService.staffShift.findFirst.mockResolvedValue(null);

      const createdShift = {
        id: 'shift-uuid',
        staffId: 'staff-uuid',
        shiftTemplateId: 'template-uuid',
        shiftDate: new Date('2026-06-11'),
        status: 'Draft',
        staff: {
          firstName: 'Jane',
          lastName: 'Doe',
        },
        shiftTemplate: {
          shiftName: 'Morning Shift Template',
        },
      };
      mockPrismaService.staffShift.create.mockResolvedValue(createdShift);

      const result = await service.assignShift('supervisor-uuid', {
        staffId: 'staff-uuid',
        shiftTemplateId: 'template-uuid',
        shiftDate: '2026-06-11',
      });

      expect(result).toBeDefined();
      expect(result.status).toBe('Draft');
      expect(mockPrismaService.staffShift.create).toHaveBeenCalled();
    });
  });

  describe('publishSchedule', () => {
    it('should update draft shifts to Published status in the date range', async () => {
      const mockShifts = [{ id: 'shift-1' }, { id: 'shift-2' }];
      mockPrismaService.staffShift.findMany.mockResolvedValue(mockShifts);
      mockPrismaService.staffShift.updateMany.mockResolvedValue({ count: 2 });

      const result = await service.publishSchedule('supervisor-uuid', {
        startDate: '2026-06-11',
        endDate: '2026-06-17',
      });

      expect(result.success).toBe(true);
      expect(result.count).toBe(2);
      expect(mockPrismaService.staffShift.updateMany).toHaveBeenCalledWith({
        where: {
          shiftDate: {
            gte: new Date('2026-06-11'),
            lte: new Date('2026-06-17'),
          },
          status: 'Draft',
        },
        data: { status: 'Published' },
      });
    });
  });

  describe('editShiftTimes', () => {
    it('should update individual shift overriding times', async () => {
      const mockShift = {
        id: 'shift-1',
        staffId: 'staff-uuid',
        shiftDate: new Date(),
        staff: { firstName: 'Jane', lastName: 'Doe' },
      };
      mockPrismaService.staffShift.findUnique.mockResolvedValue(mockShift);
      mockPrismaService.staffShift.update.mockResolvedValue({
        ...mockShift,
        startTime: new Date('1970-01-01T08:00:00Z'),
      });

      const result = await service.editShiftTimes(
        'supervisor-uuid',
        'shift-1',
        {
          startTime: '08:00',
          endTime: '16:00',
        },
      );

      expect(result).toBeDefined();
      expect(mockPrismaService.staffShift.update).toHaveBeenCalledWith({
        where: { id: 'shift-1' },
        data: {
          startTime: new Date('1970-01-01T08:00:00Z'),
          endTime: new Date('1970-01-01T16:00:00Z'),
          durationHours: undefined,
        },
      });
    });
  });

  describe('replaceStaff', () => {
    it('should hot-swap the staff member and cascade update active assignments on the same date', async () => {
      const mockShift = {
        id: 'shift-1',
        staffId: 'staff-old',
        shiftDate: new Date('2026-06-12T00:00:00.000Z'),
        staff: { firstName: 'Jane', lastName: 'Doe' },
      };
      const mockReplacement = {
        id: 'staff-new',
        firstName: 'John',
        lastName: 'Smith',
      };
      const mockAssignments = [{ id: 'assign-1', status: 'Assigned' }];

      mockPrismaService.staffShift.findUnique.mockResolvedValue(mockShift);
      mockPrismaService.staff.findUnique.mockResolvedValue(mockReplacement);
      mockPrismaService.staffShift.findFirst.mockResolvedValue(null);
      mockPrismaService.assignment.findMany.mockResolvedValue(mockAssignments);

      await service.replaceStaff('supervisor-uuid', 'shift-1', 'staff-new');

      expect(mockPrismaService.staffShift.update).toHaveBeenCalledWith({
        where: { id: 'shift-1' },
        data: { staffId: 'staff-new' },
      });

      // Verification of assignments selection
      expect(mockPrismaService.assignment.findMany).toHaveBeenCalled();
      expect(mockPrismaService.assignment.update).toHaveBeenCalledWith({
        where: { id: 'assign-1' },
        data: { assignedStaffId: 'staff-new' },
      });
      expect(mockPrismaService.assignmentHistory.create).toHaveBeenCalled();
    });
  });
});
