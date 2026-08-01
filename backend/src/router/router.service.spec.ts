import { Test, TestingModule } from '@nestjs/testing';
import { RouterService } from './router.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { AuditService } from '../audit/audit.service';
import { AppGateway } from '../websocket/app.gateway';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WorkflowService } from '../workflow/workflow.service';

describe('RouterService Step 2 Gates & Scoring Engine', () => {
  let service: RouterService;
  let prisma: PrismaService;

  const mockPrismaService = {
    $transaction: jest
      .fn()
      .mockImplementation((callback) => callback(mockPrismaService)),
    $executeRaw: jest.fn().mockResolvedValue(1),
    staff: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    systemConfig: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    role: {
      findUnique: jest.fn(),
    },
    user: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    assignment: {
      create: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    assignmentEngineLog: {
      create: jest.fn(),
    },
    assignmentHistory: {
      create: jest.fn(),
    },
    notification: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    theatreRequest: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    emergencyRequest: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockNotificationService = {
    queueAlert: jest.fn().mockResolvedValue({}),
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({}),
  };

  const mockAppGateway = {
    broadcast: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    mockPrismaService.staff.findMany = jest.fn();
    mockPrismaService.staff.findUnique = jest.fn();
    mockPrismaService.systemConfig.findFirst = jest
      .fn()
      .mockImplementation(async (args) => {
        if (args.where.configKey === 'RECENT_ASSIGNMENT_THRESHOLD_MINUTES') {
          return { configValue: '60' };
        }
        if (args.where.configKey === 'RECENT_ASSIGNMENT_PENALTY') {
          return { configValue: '20.0' };
        }
        return null;
      });
    mockPrismaService.role.findUnique = jest
      .fn()
      .mockResolvedValue({ id: 'admin-role-id' });
    mockPrismaService.user.findFirst = jest
      .fn()
      .mockResolvedValue({ id: 'admin-user-id' });
    mockPrismaService.user.findMany = jest.fn().mockResolvedValue([]);
    mockPrismaService.assignment.create = jest
      .fn()
      .mockImplementation((args) => ({
        id: 'new-assignment-id',
        ...args.data,
      }));
    mockPrismaService.assignment.findMany = jest.fn().mockResolvedValue([]);
    mockPrismaService.assignment.findUnique = jest
      .fn()
      .mockResolvedValue({ id: 'new-assignment-id', status: 'Sent' });
    mockPrismaService.assignment.update = jest.fn();
    mockPrismaService.assignmentHistory.create = jest.fn();
    mockPrismaService.assignmentEngineLog = { create: jest.fn() };
    mockPrismaService.notification.findMany = jest.fn().mockResolvedValue([]);
    mockPrismaService.theatreRequest.findUnique = jest.fn();
    mockPrismaService.theatreRequest.update = jest.fn();
    mockPrismaService.emergencyRequest.findUnique = jest.fn();
    mockPrismaService.emergencyRequest.update = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RouterService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: AppGateway, useValue: mockAppGateway },
        {
          provide: WorkflowService,
          useValue: {
            checkAssignmentTransition: jest.fn().mockResolvedValue(true),
            assignmentStateMachine: {
              transition: jest.fn().mockResolvedValue(true),
            },
            emergencyStateMachine: {
              transition: jest.fn().mockResolvedValue(true),
            },
          },
        },
      ],
    }).compile();

    service = module.get<RouterService>(RouterService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  function createMockStaff(overrides: Partial<any> = {}) {
    return {
      id: 'staff-1',
      employeeNumber: 'EMP-001',
      firstName: 'Jane',
      lastName: 'Doe',
      mobileNumber: '+966500000000',
      email: 'jane.doe@radflow.com',
      departmentId: 'dept-1',
      employmentStatus: 'Full-Time',
      isActive: true,
      status: 'Active',
      availability: 'Available',
      staffShifts: [
        {
          id: 'ss-1',
          shiftDate: new Date('2026-06-12T00:00:00Z'),
          shiftTemplate: {
            active: true,
            startTime: new Date('1970-01-01T07:00:00Z'),
            endTime: new Date('1970-01-01T15:00:00Z'),
          },
        },
      ],
      leaveRequests: [],
      staffQualifications: [],
      assignments: [],
      ...overrides,
    };
  }

  describe('Active Shift Validation Gate', () => {
    it('should retain a candidate whose shift is currently live', async () => {
      const mockStaff = createMockStaff();
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T10:00:00Z');
      const result = await service.candidateSelection(
        { requestType: 'emergency', location: 'ED-1', modality: 'X-Ray' },
        now,
      );

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('staff-1');
    });

    it('should eliminate a candidate whose shift is expired', async () => {
      const mockStaff = createMockStaff();
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T18:00:00Z');
      const result = await service.candidateSelection(
        { requestType: 'emergency', location: 'ED-1', modality: 'X-Ray' },
        now,
      );

      expect(result).toHaveLength(0);
    });

    it('should retain a candidate whose shift crosses midnight and is currently live', async () => {
      const mockStaff = createMockStaff({
        staffShifts: [
          {
            id: 'ss-2',
            shiftDate: new Date('2026-06-11T00:00:00Z'),
            shiftTemplate: {
              active: true,
              startTime: new Date('1970-01-01T22:00:00Z'),
              endTime: new Date('1970-01-01T06:00:00Z'),
            },
          },
        ],
      });
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T02:00:00Z');
      const result = await service.candidateSelection(
        { requestType: 'emergency', location: 'ED-1', modality: 'X-Ray' },
        now,
      );

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('staff-1');
    });
  });

  describe('Leave Absence Exclusion Gate', () => {
    it('should eliminate a candidate who has an approved Annual Leave covering now', async () => {
      const mockStaff = createMockStaff({
        leaveRequests: [
          {
            id: 'leave-1',
            status: 'Approved',
            leaveType: { name: 'Annual Leave' },
            startDate: new Date('2026-06-12T00:00:00Z'),
            endDate: new Date('2026-06-12T00:00:00Z'),
          },
        ],
      });
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T10:00:00Z');
      const result = await service.candidateSelection(
        { requestType: 'emergency', location: 'ED-1', modality: 'X-Ray' },
        now,
      );

      expect(result).toHaveLength(0);
    });

    it('should retain a candidate whose approved leave is on a different date', async () => {
      const mockStaff = createMockStaff({
        leaveRequests: [
          {
            id: 'leave-1',
            status: 'Approved',
            leaveType: { name: 'Annual Leave' },
            startDate: new Date('2026-06-13T00:00:00Z'),
            endDate: new Date('2026-06-14T00:00:00Z'),
          },
        ],
      });
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T10:00:00Z');
      const result = await service.candidateSelection(
        { requestType: 'emergency', location: 'ED-1', modality: 'X-Ray' },
        now,
      );

      expect(result).toHaveLength(1);
    });

    it('should retain a candidate whose leave is not approved (e.g. Pending)', async () => {
      const mockStaff = createMockStaff({
        leaveRequests: [
          {
            id: 'leave-1',
            status: 'Pending',
            leaveType: { name: 'Annual Leave' },
            startDate: new Date('2026-06-12T00:00:00Z'),
            endDate: new Date('2026-06-12T00:00:00Z'),
          },
        ],
      });
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T10:00:00Z');
      const result = await service.candidateSelection(
        { requestType: 'emergency', location: 'ED-1', modality: 'X-Ray' },
        now,
      );

      expect(result).toHaveLength(1);
    });
  });

  describe('Availability State Filter', () => {
    it('should exclude staff members marked as Off Shift', async () => {
      const mockStaff = createMockStaff({ availability: 'Off Shift' });
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T10:00:00Z');
      const result = await service.candidateSelection(
        { requestType: 'emergency', location: 'ED-1', modality: 'X-Ray' },
        now,
      );

      expect(result).toHaveLength(0);
    });

    it('should exclude staff members marked as On Leave', async () => {
      const mockStaff = createMockStaff({ availability: 'On Leave' });
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T10:00:00Z');
      const result = await service.candidateSelection(
        { requestType: 'emergency', location: 'ED-1', modality: 'X-Ray' },
        now,
      );

      expect(result).toHaveLength(0);
    });

    it('should exclude staff members marked as Inactive', async () => {
      const mockStaff = createMockStaff({ status: 'Inactive' });
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T10:00:00Z');
      const result = await service.candidateSelection(
        { requestType: 'emergency', location: 'ED-1', modality: 'X-Ray' },
        now,
      );

      expect(result).toHaveLength(0);
    });
  });

  describe('Modality Qualification Hard-Match Engine', () => {
    it('should retain MRI candidate for MRI request when qualified', async () => {
      const mockStaff = createMockStaff({
        staffQualifications: [
          {
            qualification: { code: 'MRI', name: 'MRI Certification' },
          },
        ],
      });
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T10:00:00Z');
      const result = await service.candidateSelection(
        { requestType: 'emergency', location: 'ED-1', modality: 'MRI' },
        now,
      );

      expect(result).toHaveLength(1);
    });

    it('should eliminate MRI candidate for MRI request when not qualified', async () => {
      const mockStaff = createMockStaff({
        staffQualifications: [
          {
            qualification: { code: 'CT', name: 'CT Certification' },
          },
        ],
      });
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T10:00:00Z');
      const result = await service.candidateSelection(
        { requestType: 'emergency', location: 'ED-1', modality: 'MRI' },
        now,
      );

      expect(result).toHaveLength(0);
    });

    it('should eliminate candidate for C-ARM request when lacking C-ARM badge', async () => {
      const mockStaff = createMockStaff({
        staffQualifications: [
          {
            qualification: { code: 'CT', name: 'CT Certification' },
          },
        ],
      });
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T10:00:00Z');
      const result = await service.candidateSelection(
        {
          requestType: 'theatre',
          theatreRoom: 'OR-1',
          modality: 'X-Ray',
          cArmRequests: [{ qualificationLock: true }],
        },
        now,
      );

      expect(result).toHaveLength(0);
    });

    it('should retain candidate for C-ARM request when possessing C-ARM badge', async () => {
      const mockStaff = createMockStaff({
        staffQualifications: [
          {
            qualification: { code: 'C-ARM', name: 'C-Arm Certification' },
          },
        ],
      });
      mockPrismaService.staff.findMany.mockResolvedValue([mockStaff]);

      const now = new Date('2026-06-12T10:00:00Z');
      const result = await service.candidateSelection(
        {
          requestType: 'theatre',
          theatreRoom: 'OR-1',
          modality: 'X-Ray',
          cArmRequests: [{ qualificationLock: true }],
        },
        now,
      );

      expect(result).toHaveLength(1);
    });
  });

  describe('Scoring Pipeline & Concurrency Shields', () => {
    it('should correctly calculate final score using TDD formula metrics and assign the highest scoring technologist', async () => {
      const mockRequest = {
        id: 'request-123',
        patientIdentifier: 'PAT-001',
        urgencyLevel: 'High',
        status: 'Pending',
        modality: 'CT',
        location: 'ED-Trauma-1',
        triagePriority: 1,
        createdAt: new Date('2026-06-12T09:50:00Z'),
      };

      // Set up Candidate A: Available, 0 workload, 5 hours shift remaining, qualified, no recent assignment
      const candidateA = createMockStaff({
        id: 'tech-a',
        availability: 'Available',
        lastProcedureCompletedAt: new Date('2026-06-12T01:00:00Z'),
        staffQualifications: [
          { qualification: { code: 'CT', name: 'CT Certification' } },
        ],
        staffShifts: [
          {
            id: 'ss-a',
            shiftDate: new Date('2026-06-12T00:00:00Z'),
            shiftTemplate: {
              active: true,
              startTime: new Date('1970-01-01T07:00:00Z'),
              endTime: new Date('1970-01-01T15:00:00Z'),
            },
          },
        ],
        assignments: [],
      });

      // Set up Candidate B: Busy, 1 task workload, 2 hours remaining, qualified, recent assignment
      const candidateB = createMockStaff({
        id: 'tech-b',
        availability: 'Busy',
        lastProcedureCompletedAt: new Date('2026-06-12T09:30:00Z'), // 30 minutes ago relative to now (10:00)
        staffQualifications: [
          { qualification: { code: 'CT', name: 'CT Certification' } },
        ],
        staffShifts: [
          {
            id: 'ss-b',
            shiftDate: new Date('2026-06-12T00:00:00Z'),
            shiftTemplate: {
              active: true,
              startTime: new Date('1970-01-01T07:00:00Z'),
              endTime: new Date('1970-01-01T12:00:00Z'),
            },
          },
        ],
        assignments: [
          { id: 'assign-prev', status: 'Assigned', completedAt: null },
        ],
      });

      mockPrismaService.emergencyRequest.findUnique.mockResolvedValue(
        mockRequest,
      );
      mockPrismaService.systemConfig.findFirst.mockImplementation(
        async (args) => {
          if (args.where.configKey === 'RECENT_ASSIGNMENT_THRESHOLD_MINUTES') {
            return { configValue: '60' };
          }
          if (args.where.configKey === 'RECENT_ASSIGNMENT_PENALTY') {
            return { configValue: '20.0' };
          }
          return null;
        },
      );

      mockPrismaService.staff.findMany.mockResolvedValue([
        candidateA,
        candidateB,
      ]);
      mockPrismaService.staff.findUnique.mockImplementation(async (args) => {
        if (args.where.id === 'tech-a') return candidateA;
        if (args.where.id === 'tech-b') return candidateB;
        return null;
      });

      mockPrismaService.role.findUnique.mockResolvedValue({
        id: 'admin-role-id',
      });
      mockPrismaService.user.findFirst.mockResolvedValue({
        id: 'admin-user-id',
      });
      mockPrismaService.assignment.create.mockImplementation((args) => {
        return { id: 'new-assignment-id', ...args.data };
      });

      const now = new Date('2026-06-12T10:00:00Z');
      jest.useFakeTimers().setSystemTime(now);

      const result = await service.assignRequest(
        'request-123',
        'emergency',
        'admin-user-id',
      );

      // Total A = 100 + 100 + 40 + 2.0 (timezone-adjusted) + 100 (Emergency priority boost) - 0 = 342.0
      expect(result.assignment!.score).toBeCloseTo(342.0);

      // Verify row-level lock execution
      expect(mockPrismaService.$executeRaw).toHaveBeenCalled();

      jest.useRealTimers();
    });

    it('should throw an exception if concurrent assignment updates the state to busy before lock acquisition', async () => {
      const mockRequest = {
        id: 'request-123',
        status: 'Pending',
        modality: 'CT',
        location: 'ED-Trauma-1',
        triagePriority: 1,
        createdAt: new Date('2026-06-12T09:50:00Z'),
      };

      const candidateA = createMockStaff({
        id: 'tech-a',
        availability: 'Available',
        staffQualifications: [
          { qualification: { code: 'CT', name: 'CT Certification' } },
        ],
        staffShifts: [
          {
            id: 'ss-a',
            shiftDate: new Date('2026-06-12T00:00:00Z'),
            shiftTemplate: {
              active: true,
              startTime: new Date('1970-01-01T07:00:00Z'),
              endTime: new Date('1970-01-01T15:00:00Z'),
            },
          },
        ],
      });

      mockPrismaService.emergencyRequest.findUnique.mockResolvedValue(
        mockRequest,
      );
      mockPrismaService.staff.findMany.mockResolvedValue([candidateA]);

      // Mock that after lock select, candidate A availability is read as Off Shift (changed concurrently)
      mockPrismaService.staff.findUnique.mockResolvedValue({
        ...candidateA,
        availability: 'Off Shift',
      });

      const now = new Date('2026-06-12T10:00:00Z');
      jest.useFakeTimers().setSystemTime(now);

      await expect(
        service.assignRequest('request-123', 'emergency', 'admin-user-id'),
      ).rejects.toThrow(BadRequestException);

      jest.useRealTimers();
    });

    it('should escalate request to Unassigned_Escalated if no candidates are available', async () => {
      const mockRequest = {
        id: 'request-empty',
        status: 'Pending',
        modality: 'CT',
        location: 'ED-Trauma-1',
        triagePriority: 1,
      };

      mockPrismaService.emergencyRequest.findUnique.mockResolvedValue(
        mockRequest,
      );
      mockPrismaService.staff.findMany.mockResolvedValue([]); // No candidates
      mockPrismaService.user.findMany.mockResolvedValue([
        { id: 'supervisor-1' },
      ]);

      const result = await service.assignRequest(
        'request-empty',
        'emergency',
        'admin-user-id',
      );

      expect(result.escalated).toBe(true);
      expect(mockPrismaService.emergencyRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'request-empty' },
          data: { status: 'Unassigned_Escalated' },
        }),
      );
    });

    it('should send alerts and trigger re-assignment if emergency request is unacknowledged for 15m', async () => {
      const now = new Date('2026-06-12T10:20:00Z');
      jest.useFakeTimers().setSystemTime(now);

      const mockAssignment = {
        id: 'assignment-timeout',
        createdAt: new Date('2026-06-12T10:00:00Z'), // 20 minutes ago
        assignedStaffId: 'tech-timeout',
        createdBy: 'admin-user-id',
        staff: {
          id: 'tech-timeout',
          userId: 'user-timeout',
          firstName: 'John',
          lastName: 'Timeout',
        },
        emergencyRequest: {
          id: 'request-timeout',
        },
        theatreRequest: null,
      };

      mockPrismaService.assignment.findMany.mockResolvedValue([mockAssignment]);
      mockPrismaService.notification.findMany.mockResolvedValue([]); // No notifications sent yet
      mockPrismaService.user.findMany.mockResolvedValue([
        { id: 'supervisor-1' },
      ]);
      mockPrismaService.staff.findMany.mockResolvedValue([]); // No new candidates on re-assignment

      // Spy on assignRequest
      const assignRequestSpy = jest
        .spyOn(service, 'assignRequest')
        .mockResolvedValue({ escalated: true });

      await service.checkAssignmentTimeouts();

      expect(mockNotificationService.queueAlert).toHaveBeenCalledWith(
        'ASSIGNMENT_REMINDER_3',
        'user-timeout',
        expect.any(String),
        expect.any(String),
        expect.any(Object),
      );

      expect(mockNotificationService.queueAlert).toHaveBeenCalledWith(
        'ROUTING_ESCALATION',
        'supervisor-1',
        expect.any(String),
        expect.any(String),
        expect.any(Object),
      );

      // Verify transaction queries (cancellation and release)
      expect(mockPrismaService.assignment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'assignment-timeout' },
          data: {
            status: 'Cancelled',
            escalationCount: { increment: 1 },
          },
        }),
      );

      expect(mockPrismaService.staff.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'tech-timeout' },
          data: { availability: 'Available' },
        }),
      );

      expect(mockPrismaService.emergencyRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'request-timeout' },
          data: { status: 'Pending', assignmentId: null },
        }),
      );

      expect(assignRequestSpy).toHaveBeenCalledWith(
        'request-timeout',
        'emergency',
        'admin-user-id',
      );

      assignRequestSpy.mockRestore();
      jest.useRealTimers();
    });
  });

  describe('Volume 6 Step 4 Durations & Logs', () => {
    it('should calculate assignmentTime and log decision in AssignmentEngineLog during assignRequest', async () => {
      const mockRequest = {
        id: 'request-123',
        status: 'Pending',
        modality: 'CT',
        location: 'ED-Trauma-1',
        triagePriority: 1,
        createdAt: new Date('2026-06-12T09:50:00Z'), // 10 minutes before 'now'
      };

      const candidateA = createMockStaff({
        id: 'tech-a',
        availability: 'Available',
        staffQualifications: [
          { qualification: { code: 'CT', name: 'CT Certification' } },
        ],
        staffShifts: [
          {
            id: 'ss-a',
            shiftDate: new Date('2026-06-12T00:00:00Z'),
            shiftTemplate: {
              active: true,
              startTime: new Date('1970-01-01T07:00:00Z'),
              endTime: new Date('1970-01-01T15:00:00Z'),
            },
          },
        ],
      });

      mockPrismaService.emergencyRequest.findUnique.mockResolvedValue(
        mockRequest,
      );
      mockPrismaService.staff.findMany.mockResolvedValue([candidateA]);
      mockPrismaService.staff.findUnique.mockResolvedValue(candidateA);

      const mockLogCreate = jest.fn();
      mockPrismaService.assignmentEngineLog = { create: mockLogCreate };

      const now = new Date('2026-06-12T10:00:00Z'); // difference is 600 seconds (10m)
      jest.useFakeTimers().setSystemTime(now);

      const result = await service.assignRequest(
        'request-123',
        'emergency',
        'admin-user-id',
      );

      expect(result.assignment).toBeDefined();
      expect(mockPrismaService.assignment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            assignmentTime: 600,
          }),
        }),
      );

      expect(mockLogCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            requestId: 'request-123',
            modality: 'CT',
            winnerId: 'tech-a',
          }),
        }),
      );

      jest.useRealTimers();
    });
  });
});
