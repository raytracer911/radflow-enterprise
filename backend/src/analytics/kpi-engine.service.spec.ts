import { Test, TestingModule } from '@nestjs/testing';
import { KpiEngineService, KpiQueryDto } from './kpi-engine.service';
import { PrismaService } from '../prisma/prisma.service';
import { ForbiddenException } from '@nestjs/common';

describe('KpiEngineService', () => {
  let service: KpiEngineService;
  let prisma: PrismaService;

  const mockPrismaService = {
    staff: {
      count: jest.fn(),
      findFirst: jest.fn(),
    },
    staffShift: {
      count: jest.fn(),
    },
    assignment: {
      count: jest.fn(),
    },
    emergencyRequest: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    theatreRequest: {
      count: jest.fn(),
    },
    cArmRequest: {
      count: jest.fn(),
    },
    notification: {
      count: jest.fn(),
    },
    auditLog: {
      count: jest.fn(),
    },
    analyticsAggregate: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KpiEngineService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<KpiEngineService>(KpiEngineService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('resolveDateRange', () => {
    const fixedNow = new Date('2026-06-12T12:00:00.000Z');

    it('should resolve preset "previous-day" correctly', () => {
      const {
        startDate,
        endDate,
        compareStartDate,
        compareEndDate,
        aggregateType,
      } = service.resolveDateRange({ preset: 'previous-day' }, fixedNow);

      expect(aggregateType).toBe('Daily');
      expect(startDate.toISOString().substring(0, 10)).toBe('2026-06-11');
      expect(endDate.toISOString().substring(0, 10)).toBe('2026-06-11');
      expect(compareStartDate?.toISOString().substring(0, 10)).toBe(
        '2026-06-10',
      );
      expect(compareEndDate?.toISOString().substring(0, 10)).toBe('2026-06-10');
    });

    it('should resolve preset "previous-month" correctly', () => {
      const {
        startDate,
        endDate,
        compareStartDate,
        compareEndDate,
        aggregateType,
      } = service.resolveDateRange({ preset: 'previous-month' }, fixedNow);

      expect(aggregateType).toBe('Monthly');
      expect(startDate.getUTCMonth()).toBe(4); // May (0-indexed 4)
      expect(endDate.getUTCMonth()).toBe(4); // May
      expect(compareStartDate?.getUTCMonth()).toBe(3); // April (0-indexed 3)
      expect(compareEndDate?.getUTCMonth()).toBe(3); // April
    });

    it('should resolve preset "previous-year" correctly', () => {
      const {
        startDate,
        endDate,
        compareStartDate,
        compareEndDate,
        aggregateType,
      } = service.resolveDateRange({ preset: 'previous-year' }, fixedNow);

      expect(aggregateType).toBe('Yearly');
      expect(startDate.getUTCFullYear()).toBe(2025);
      expect(endDate.getUTCFullYear()).toBe(2025);
      expect(compareStartDate?.getUTCFullYear()).toBe(2024);
      expect(compareEndDate?.getUTCFullYear()).toBe(2024);
    });

    it('should fallback to custom dates', () => {
      const query = {
        startDate: '2026-05-01',
        endDate: '2026-05-15',
        compare: true,
      };
      const { startDate, endDate, compareStartDate, compareEndDate } =
        service.resolveDateRange(query, fixedNow);

      expect(startDate.toISOString().substring(0, 10)).toBe('2026-05-01');
      expect(endDate.toISOString().substring(0, 10)).toBe('2026-05-15');
      // Comparison should represent preceding 14 days
      expect(compareStartDate?.toISOString().substring(0, 10)).toBe(
        '2026-04-17',
      );
      expect(compareEndDate?.toISOString().substring(0, 10)).toBe('2026-05-01');
    });
  });

  describe('calculateKpis - Authorization Boundaries', () => {
    it('should allow Supervisor role to execute cross-department queries', async () => {
      const user = { sub: 'sup-1', role: 'Supervisor' };
      const query = { departmentId: 'dept-all' };

      mockPrismaService.staff.count.mockResolvedValue(10);
      mockPrismaService.staffShift.count.mockResolvedValue(20);
      mockPrismaService.assignment.count.mockResolvedValue(5);
      mockPrismaService.emergencyRequest.count.mockResolvedValue(2);
      mockPrismaService.emergencyRequest.findMany.mockResolvedValue([]);
      mockPrismaService.theatreRequest.count.mockResolvedValue(3);
      mockPrismaService.cArmRequest.count.mockResolvedValue(1);
      mockPrismaService.notification.count.mockResolvedValue(8);
      mockPrismaService.auditLog.count.mockResolvedValue(12);

      const result = await service.calculateKpis(user, query);
      expect(result).toBeDefined();
      expect(mockPrismaService.staff.findFirst).not.toHaveBeenCalled();
    });

    it('should restrict normal Staff clinician to their assigned department', async () => {
      const user = { sub: 'staff-1', role: 'Clinician' };
      const query = { departmentId: 'dept-my' };

      mockPrismaService.staff.findFirst.mockResolvedValue({
        departmentId: 'dept-my',
      });
      mockPrismaService.staff.count.mockResolvedValue(10);
      mockPrismaService.staffShift.count.mockResolvedValue(20);
      mockPrismaService.assignment.count.mockResolvedValue(5);
      mockPrismaService.emergencyRequest.count.mockResolvedValue(2);
      mockPrismaService.emergencyRequest.findMany.mockResolvedValue([]);
      mockPrismaService.theatreRequest.count.mockResolvedValue(3);
      mockPrismaService.cArmRequest.count.mockResolvedValue(1);
      mockPrismaService.notification.count.mockResolvedValue(8);
      mockPrismaService.auditLog.count.mockResolvedValue(12);

      const result = await service.calculateKpis(user, query);
      expect(result).toBeDefined();
      expect(mockPrismaService.staff.findFirst).toHaveBeenCalledWith({
        where: { userId: 'staff-1' },
      });
    });

    it('should throw ForbiddenException if Staff attempts to read outside their department', async () => {
      const user = { sub: 'staff-1', role: 'Clinician' };
      const query = { departmentId: 'dept-other' };

      mockPrismaService.staff.findFirst.mockResolvedValue({
        departmentId: 'dept-my',
      });

      await expect(service.calculateKpis(user, query)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw ForbiddenException if Staff lacks a department profile mapping', async () => {
      const user = { sub: 'staff-1', role: 'Clinician' };
      const query = {};

      mockPrismaService.staff.findFirst.mockResolvedValue(null);

      await expect(service.calculateKpis(user, query)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('calculateKpis - Mathematical KPIs Calculations', () => {
    it('should calculate ratios and handle division by zero safely', async () => {
      const user = { sub: 'admin-1', role: 'Administrator' };
      const query = {};

      // Set zero counts to test division-by-zero protections
      mockPrismaService.staff.count.mockResolvedValue(0);
      mockPrismaService.staffShift.count.mockResolvedValue(0);
      mockPrismaService.assignment.count.mockResolvedValue(0);
      mockPrismaService.emergencyRequest.count.mockResolvedValue(0);
      mockPrismaService.emergencyRequest.findMany.mockResolvedValue([]);
      mockPrismaService.theatreRequest.count.mockResolvedValue(0);
      mockPrismaService.cArmRequest.count.mockResolvedValue(0);
      mockPrismaService.notification.count.mockResolvedValue(0);
      mockPrismaService.auditLog.count.mockResolvedValue(0);

      const result = await service.calculateKpis(user, query);

      expect(result.workforce.shiftCompliance.current).toBe(0);
      expect(result.workforce.assignmentLoad.current).toBe(0);
      expect(result.assignment.assignmentSuccessRate.current).toBe(0);
      expect(result.emergency.emergencyAvgResponseTime.current).toBe(0);
      expect(result.emergency.emergencyEscalationRate.current).toBe(0);
      expect(result.emergency.emergencyAvgCompletionTime.current).toBe(0);
      expect(result.theatre.theatreUtilizationPercentage.current).toBe(0);
      expect(result.theatre.carmUtilizationPercentage.current).toBe(0);
    });

    it('should compute correct workforce, assignments, emergency, theatre, and security metrics', async () => {
      const user = { sub: 'admin-1', role: 'Administrator' };
      const query = {};

      // Setup workforce counts
      mockPrismaService.staff.count.mockImplementation((args) => {
        if (args?.where?.status === 'Active') return 10;
        return 12; // Total staff
      });
      mockPrismaService.staffShift.count.mockImplementation((args) => {
        if (args?.where?.status === 'Published') return 18;
        return 20; // Total shifts
      });
      mockPrismaService.assignment.count.mockImplementation((args) => {
        if (args?.where?.status === 'Completed') return 8;
        if (args?.where?.status === 'Accepted') return 1;
        if (args?.where?.status === 'Rejected') return 1;
        return 10; // Created
      });

      // Setup emergency metrics
      mockPrismaService.emergencyRequest.count.mockImplementation((args) => {
        if (args?.where?.OR) return 2; // Escalated
        return 5; // Total Emergency requests
      });

      const mockCreated1 = new Date('2026-06-12T10:00:00.000Z');
      const mockAck1 = new Date('2026-06-12T10:05:00.000Z'); // 300 seconds response
      const mockCreated2 = new Date('2026-06-12T11:00:00.000Z');
      const mockAck2 = new Date('2026-06-12T11:02:30.000Z'); // 150 seconds response
      // Mean response time: 225 seconds

      mockPrismaService.emergencyRequest.findMany.mockImplementation((args) => {
        if (args?.where?.assignment) {
          // Completion duration mapping
          return [
            {
              createdAt: mockCreated1,
              assignment: {
                completedAt: new Date(mockCreated1.getTime() + 1800 * 1000),
              }, // 1800s completion
            },
          ];
        }
        return [
          { createdAt: mockCreated1, acknowledgedAt: mockAck1 },
          { createdAt: mockCreated2, acknowledgedAt: mockAck2 },
        ];
      });

      // Setup theatre
      mockPrismaService.theatreRequest.count.mockImplementation((args) => {
        if (args?.where?.status === 'Cancelled') return 1;
        if (args?.where?.status?.in) return 3; // Active/Completed cases
        return 4; // Total scheduled
      });

      mockPrismaService.cArmRequest.count.mockImplementation((args) => {
        if (args?.where?.OR) return 2; // Deployed/Completed C-arm
        return 3; // Total C-arm requests
      });

      // Setup security
      mockPrismaService.notification.count.mockResolvedValue(15);
      mockPrismaService.auditLog.count.mockImplementation((args) => {
        if (args?.where?.eventType === 'LOGIN_SUCCESS') return 25;
        if (args?.where?.eventType === 'AUTH_FAILURE') return 5;
        if (args?.where?.eventType === 'PERMISSION_VIOLATION') return 3;
        return 33;
      });

      const result = await service.calculateKpis(user, query);

      // Assert Workforce Calculations
      expect(result.workforce.totalStaff.current).toBe(12);
      expect(result.workforce.activeStaff.current).toBe(10);
      expect(result.workforce.shiftCompliance.current).toBe(90); // 18 / 20 * 100
      expect(result.workforce.assignmentLoad.current).toBe(1.0); // 10 / 10

      // Assert Assignment Calculations
      expect(result.assignment.assignmentsCreated.current).toBe(10);
      expect(result.assignment.assignmentsCompleted.current).toBe(8);
      expect(result.assignment.assignmentSuccessRate.current).toBe(80); // 8 / 10 * 100

      // Assert Emergency Calculations
      expect(result.emergency.emergencyTotalCount.current).toBe(5);
      expect(result.emergency.emergencyAvgResponseTime.current).toBe(225); // 450 / 2
      expect(result.emergency.emergencyEscalationRate.current).toBe(40); // 2 / 5 * 100
      expect(result.emergency.emergencyAvgCompletionTime.current).toBe(1800); // 1800 / 1

      // Assert Theatre & C-Arm Calculations
      expect(result.theatre.theatreCasesScheduled.current).toBe(4);
      expect(result.theatre.theatreDelayedProcedures.current).toBe(4); // delayed matches count mockup
      expect(result.theatre.theatreCancelledProcedures.current).toBe(1);
      expect(result.theatre.theatreUtilizationPercentage.current).toBe(75); // 3 / 4 * 100
      expect(result.theatre.carmUtilizationPercentage.current).toBeCloseTo(
        66.66,
        1,
      ); // 2 / 3 * 100

      // Assert Security Calculations
      expect(result.security.notificationsDelivered.current).toBe(15);
      expect(result.security.userLogins.current).toBe(25);
      expect(result.security.failedLogins.current).toBe(5);
      expect(result.security.permissionViolations.current).toBe(3);
    });
  });

  describe('calculateKpis - Comparison & Delta Calculations', () => {
    it('should output correct trends and percentage deltas compared to previous metrics', async () => {
      const user = { sub: 'admin-1', role: 'Administrator' };
      const query = { preset: 'previous-day', compare: true };

      // Mock aggregate table to return null so it performs dynamic scans
      mockPrismaService.analyticsAggregate.findFirst.mockResolvedValue(null);

      // Mock scan calls: mock staff counts dynamically by date ranges
      const today = new Date();
      const currentExpected = new Date(today);
      currentExpected.setDate(today.getDate() - 1);
      const previousExpected = new Date(today);
      previousExpected.setDate(today.getDate() - 2);

      const currentDateString = currentExpected.toISOString().substring(0, 10);
      const previousDateString = previousExpected
        .toISOString()
        .substring(0, 10);

      mockPrismaService.staff.count.mockImplementation((args) => {
        const dateGte = args?.where?.leaveRequests?.some?.startDate?.lte;
        if (dateGte) {
          const dateStr = dateGte.toISOString().substring(0, 10);
          if (dateStr === currentDateString) {
            // Current: 2 staff on leave
            return 2;
          } else if (dateStr === previousDateString) {
            // Previous: 1 staff on leave
            return 1;
          }
        }
        return 10; // fallback staff count
      });

      mockPrismaService.staffShift.count.mockResolvedValue(0);
      mockPrismaService.assignment.count.mockResolvedValue(0);
      mockPrismaService.emergencyRequest.count.mockResolvedValue(0);
      mockPrismaService.emergencyRequest.findMany.mockResolvedValue([]);
      mockPrismaService.theatreRequest.count.mockResolvedValue(0);
      mockPrismaService.cArmRequest.count.mockResolvedValue(0);
      mockPrismaService.notification.count.mockResolvedValue(0);
      mockPrismaService.auditLog.count.mockResolvedValue(0);

      const result = await service.calculateKpis(user, query);

      expect(result.workforce.onLeaveStaff.current).toBe(2);
      expect(result.workforce.onLeaveStaff.previous).toBe(1);
      expect(result.workforce.onLeaveStaff.delta).toBe(1);
      expect(result.workforce.onLeaveStaff.percentageDelta).toBe(100); // (2 - 1) / 1 * 100
    });
  });
});
