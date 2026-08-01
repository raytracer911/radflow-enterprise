import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  validateBR001,
  validateBR002,
  validateBR003,
  validateBR004,
  validateBR005,
  validateBR006,
  validateBR007,
  validateBR008,
  validateBR009,
  validateBR010,
} from './business-rules.validator';

describe('Business Rules Validation Engine', () => {
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      staff: {
        findUnique: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
      theatreRequest: {
        findFirst: jest.fn(),
      },
      staffQualification: {
        findFirst: jest.fn(),
      },
      leaveRequest: {
        findFirst: jest.fn(),
      },
      staffShift: {
        findFirst: jest.fn(),
      },
      backupLog: {
        findFirst: jest.fn(),
      },
    };
  });

  describe('BR-001: Assignment Creation (Active & Available)', () => {
    it('should throw BadRequestException if staff is not active', async () => {
      mockPrisma.staff.findUnique.mockResolvedValue({
        id: 'staff-1',
        status: 'Inactive',
        availability: 'Available',
      });
      await expect(
        validateBR001(mockPrisma, {
          assignedStaffId: 'staff-1',
          assignmentType: 'THEATRE',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if staff is not available (Busy) for non-Emergency/Critical', async () => {
      mockPrisma.staff.findUnique.mockResolvedValue({
        id: 'staff-1',
        status: 'Active',
        availability: 'Busy',
      });
      await expect(
        validateBR001(mockPrisma, {
          assignedStaffId: 'staff-1',
          assignmentType: 'THEATRE',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow busy staff if assignment type is Emergency/Critical', async () => {
      mockPrisma.staff.findUnique.mockResolvedValue({
        id: 'staff-1',
        status: 'Active',
        availability: 'Busy',
      });
      await expect(
        validateBR001(mockPrisma, {
          assignedStaffId: 'staff-1',
          assignmentType: 'EMERGENCY',
        }),
      ).resolves.not.toThrow();
    });

    it('should throw BadRequestException if staff is suspended', async () => {
      mockPrisma.staff.findUnique.mockResolvedValue({
        id: 'staff-1',
        status: 'Suspended',
        availability: 'Available',
      });
      await expect(
        validateBR001(mockPrisma, {
          assignedStaffId: 'staff-1',
          assignmentType: 'THEATRE',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('BR-002: Emergency Creation (ED Trauma & Priority)', () => {
    it('should throw BadRequestException if location is missing', async () => {
      await expect(
        validateBR002(mockPrisma, {
          location: '',
          priority: 'Critical',
          requestingUserId: 'user-1',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if requestingUserId is missing', async () => {
      await expect(
        validateBR002(mockPrisma, {
          location: 'ED Room 1',
          priority: 'Critical',
          requestingUserId: '',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow valid emergency payload', async () => {
      await expect(
        validateBR002(mockPrisma, {
          location: 'ED Room 1',
          priority: 'Critical',
          requestingUserId: 'user-1',
        }),
      ).resolves.not.toThrow();
    });
  });

  describe('BR-003: Theatre Scheduling (Non-past & Non-overlap)', () => {
    it('should throw BadRequestException if scheduled time is in the past', () => {
      const pastDate = new Date(Date.now() - 3600000); // 1 hour ago
      expect(() =>
        validateBR003({
          scheduledDatetime: pastDate,
          durationMinutes: 60,
          theatreRoom: 'OR-1',
        }),
      ).toThrow(BadRequestException);
    });

    it('should allow scheduling in the future', () => {
      const futureDate = new Date(Date.now() + 3600000); // 1 hour from now
      expect(() =>
        validateBR003({
          scheduledDatetime: futureDate,
          durationMinutes: 60,
          theatreRoom: 'OR-1',
        }),
      ).not.toThrow();
    });
  });

  describe('BR-004: C-Arm Qualification', () => {
    it('should throw BadRequestException if technician lacks active C-Arm qualification', async () => {
      mockPrisma.staffQualification.findFirst.mockResolvedValue(null);
      await expect(validateBR004(mockPrisma, 'staff-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should allow assignment if technician has active C-Arm qualification', async () => {
      mockPrisma.staffQualification.findFirst.mockResolvedValue({
        id: 'qual-1',
      });
      await expect(validateBR004(mockPrisma, 'staff-1')).resolves.not.toThrow();
    });
  });

  describe('BR-005: Leave Submission (Valid Date & Non-overlap)', () => {
    it('should throw BadRequestException if start date is after end date', async () => {
      const start = new Date('2026-06-25');
      const end = new Date('2026-06-20');
      await expect(
        validateBR005(mockPrisma, 'staff-1', start, end),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if overlapping leave request exists', async () => {
      const start = new Date('2026-06-20');
      const end = new Date('2026-06-25');
      mockPrisma.leaveRequest.findFirst.mockResolvedValue({ id: 'leave-1' });
      await expect(
        validateBR005(mockPrisma, 'staff-1', start, end),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow valid leave request', async () => {
      const start = new Date('2026-06-20');
      const end = new Date('2026-06-25');
      mockPrisma.leaveRequest.findFirst.mockResolvedValue(null);
      await expect(
        validateBR005(mockPrisma, 'staff-1', start, end),
      ).resolves.not.toThrow();
    });
  });

  describe('BR-006: Shift Assignment (Non-overlap & Active Shift)', () => {
    it('should throw BadRequestException if staff has approved leave on shift date', async () => {
      const date = new Date('2026-06-20');
      mockPrisma.leaveRequest.findFirst.mockResolvedValue({ id: 'leave-1' });
      await expect(validateBR006(mockPrisma, 'staff-1', date)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException if staff already has shift assigned on shift date', async () => {
      const date = new Date('2026-06-20');
      mockPrisma.leaveRequest.findFirst.mockResolvedValue(null);
      mockPrisma.staffShift.findFirst.mockResolvedValue({ id: 'shift-1' });
      await expect(validateBR006(mockPrisma, 'staff-1', date)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should allow shift assignment if no conflicts', async () => {
      const date = new Date('2026-06-20');
      mockPrisma.leaveRequest.findFirst.mockResolvedValue(null);
      mockPrisma.staffShift.findFirst.mockResolvedValue(null);
      await expect(
        validateBR006(mockPrisma, 'staff-1', date),
      ).resolves.not.toThrow();
    });
  });

  describe('BR-007: Account Deactivation (Admin Only)', () => {
    it('should throw ForbiddenException if actor is not an Administrator', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        role: { name: 'Supervisor' },
      });
      await expect(validateBR007(mockPrisma, 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should allow deactivation if actor is an Administrator', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        role: { name: 'Administrator' },
      });
      await expect(validateBR007(mockPrisma, 'user-1')).resolves.not.toThrow();
    });
  });

  describe('BR-008: Backup Restore (Admin & Verified)', () => {
    it('should throw ForbiddenException if actor is not an Administrator', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        role: { name: 'Supervisor' },
      });
      await expect(
        validateBR008(mockPrisma, 'user-1', 'backup.enc'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw BadRequestException if backup log not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        role: { name: 'Administrator' },
      });
      mockPrisma.backupLog.findFirst.mockResolvedValue(null);
      await expect(
        validateBR008(mockPrisma, 'user-1', 'backup.enc'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if backup is not verified', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        role: { name: 'Administrator' },
      });
      mockPrisma.backupLog.findFirst.mockResolvedValue({
        id: 'log-1',
        verificationStatus: 'Failed',
      });
      await expect(
        validateBR008(mockPrisma, 'user-1', 'backup.enc'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow restore if actor is Administrator and backup is verified', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        role: { name: 'Administrator' },
      });
      mockPrisma.backupLog.findFirst.mockResolvedValue({
        id: 'log-1',
        verificationStatus: 'Verified',
      });
      await expect(
        validateBR008(mockPrisma, 'user-1', 'backup.enc'),
      ).resolves.not.toThrow();
    });
  });

  describe('BR-009: RIS Enablement (Admin Only)', () => {
    it('should throw ForbiddenException if actor is not an Administrator', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        role: { name: 'Supervisor' },
      });
      await expect(validateBR009(mockPrisma, 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should allow RIS enablement if actor is an Administrator', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        role: { name: 'Administrator' },
      });
      await expect(validateBR009(mockPrisma, 'user-1')).resolves.not.toThrow();
    });
  });

  describe('BR-010: HL7 Enablement (Admin Only)', () => {
    it('should throw ForbiddenException if actor is not an Administrator', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        role: { name: 'Supervisor' },
      });
      await expect(validateBR010(mockPrisma, 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should allow HL7 enablement if actor is an Administrator', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        role: { name: 'Administrator' },
      });
      await expect(validateBR010(mockPrisma, 'user-1')).resolves.not.toThrow();
    });
  });
});
