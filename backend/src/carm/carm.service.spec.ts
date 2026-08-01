import { Test, TestingModule } from '@nestjs/testing';
import { CArmService } from './carm.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { AuditService } from '../audit/audit.service';
import { NotFoundException, BadRequestException } from '@nestjs/common';

describe('CArmService', () => {
  let service: CArmService;
  let prisma: PrismaService;

  const mockPrismaService = {
    $transaction: jest
      .fn()
      .mockImplementation((callback) => callback(mockPrismaService)),
    theatreRequest: {
      findUnique: jest.fn(),
    },
    staff: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    cArmRequest: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
    },
  };

  const mockNotificationService = {
    queueAlert: jest.fn().mockResolvedValue({}),
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({}),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CArmService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<CArmService>(CArmService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should throw NotFoundException if parent case not found', async () => {
      mockPrismaService.theatreRequest.findUnique.mockResolvedValue(null);
      await expect(
        service.create('admin-uuid', {
          theatreRequestId: 'missing-id',
          scheduledDatetime: new Date().toISOString(),
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if assigned staff does not possess C-Arm qualification', async () => {
      mockPrismaService.theatreRequest.findUnique.mockResolvedValue({
        id: 'case-1',
        location: 'OR-1',
      });
      mockPrismaService.staff.findUnique.mockResolvedValue({
        id: 'staff-1',
        firstName: 'Jane',
        lastName: 'Doe',
        staffQualifications: [],
      });

      await expect(
        service.create('admin-uuid', {
          theatreRequestId: 'case-1',
          scheduledDatetime: new Date().toISOString(),
          assignedStaffId: 'staff-1',
          qualificationLock: true,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should create C-Arm request successfully if staff has qualification', async () => {
      mockPrismaService.theatreRequest.findUnique.mockResolvedValue({
        id: 'case-1',
        location: 'OR-1',
      });
      mockPrismaService.staff.findUnique.mockResolvedValue({
        id: 'staff-1',
        firstName: 'Jane',
        lastName: 'Doe',
        staffQualifications: [
          { qualification: { name: 'C-ARM', code: 'C-ARM' } },
        ],
      });
      mockPrismaService.cArmRequest.create.mockResolvedValue({
        id: 'carm-req-1',
        status: 'Created',
      });

      const result = await service.create('admin-uuid', {
        theatreRequestId: 'case-1',
        scheduledDatetime: new Date().toISOString(),
        assignedStaffId: 'staff-1',
        qualificationLock: true,
      });

      expect(prisma.cArmRequest.create).toHaveBeenCalled();
      expect(result.id).toBe('carm-req-1');
    });
  });

  describe('assign', () => {
    it('should assign qualified staff successfully', async () => {
      mockPrismaService.cArmRequest.findUnique.mockResolvedValue({
        id: 'carm-req-1',
        status: 'Created',
        assignedStaffId: null,
        qualificationLock: true,
      });
      mockPrismaService.staff.findUnique.mockResolvedValue({
        id: 'staff-1',
        firstName: 'Jane',
        lastName: 'Doe',
        staffQualifications: [
          { qualification: { name: 'C-ARM', code: 'C-ARM' } },
        ],
      });
      mockPrismaService.cArmRequest.update.mockResolvedValue({
        id: 'carm-req-1',
        status: 'Assigned',
      });

      const result = await service.assign('admin-uuid', 'carm-req-1', {
        staffId: 'staff-1',
      });
      expect(result.status).toBe('Assigned');
    });
  });

  describe('sendReminder', () => {
    it('should send reminder and update database status flag', async () => {
      mockPrismaService.cArmRequest.findUnique.mockResolvedValue({
        id: 'carm-req-1',
        assignedStaffId: 'staff-1',
        assignedStaff: { userId: 'user-1' },
        scheduledDatetime: new Date(),
      });
      mockPrismaService.cArmRequest.update.mockResolvedValue({
        id: 'carm-req-1',
        reminderSent: true,
      });

      const result = await service.sendReminder('admin-uuid', 'carm-req-1');
      expect(mockNotificationService.queueAlert).toHaveBeenCalled();
      expect(result.reminderSent).toBe(true);
    });
  });

  describe('complete', () => {
    it('should complete C-Arm request', async () => {
      mockPrismaService.cArmRequest.findUnique.mockResolvedValue({
        id: 'carm-req-1',
        status: 'In Progress',
        assignedStaffId: 'staff-1',
      });
      mockPrismaService.cArmRequest.update.mockResolvedValue({
        id: 'carm-req-1',
        status: 'Completed',
      });

      const result = await service.complete('admin-uuid', 'carm-req-1');
      expect(result.status).toBe('Completed');
    });
  });
});
