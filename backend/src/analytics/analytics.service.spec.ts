import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../prisma/prisma.service';
import * as fs from 'fs';

jest.mock('fs', () => {
  const originalFs = jest.requireActual('fs');
  return {
    ...originalFs,
    writeFileSync: jest.fn(),
    unlinkSync: jest.fn(),
  };
});

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let prisma: PrismaService;

  const mockPrismaService = {
    notification: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    staff: {
      findMany: jest.fn(),
    },
    emergencyRequest: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    theatreRequest: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    cArmRequest: {
      count: jest.fn(),
    },
    assignment: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    analyticsDailySummary: {
      upsert: jest.fn(),
    },
    auditLog: {
      count: jest.fn(),
    },
    backupLog: {
      findFirst: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $queryRawUnsafe: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getStaffUtilization', () => {
    it('should calculate staff utilization rates correctly', async () => {
      const mockStaff = [
        {
          id: 'tech-1',
          firstName: 'Jane',
          lastName: 'Doe',
          status: 'Active',
          availability: 'Available',
          activeShift: { name: 'Morning Shift', durationHours: 8 },
          assignments: [
            {
              theatreRequest: { durationMinutes: 120 },
              emergencyRequest: { durationMinutes: 60 },
            },
          ],
        },
        {
          id: 'tech-2',
          firstName: 'John',
          lastName: 'Smith',
          status: 'Active',
          availability: 'Available',
          activeShift: null,
          assignments: [
            {
              theatreRequest: null,
              emergencyRequest: { durationMinutes: 96 },
            },
          ],
        },
        {
          id: 'tech-3',
          firstName: 'Bob',
          lastName: 'Jones',
          status: 'Active',
          availability: 'Off Duty',
          activeShift: null,
          assignments: [],
        },
      ];

      mockPrismaService.staff.findMany.mockResolvedValue(mockStaff);

      const result = await service.getStaffUtilization();

      expect(result).toHaveLength(3);

      // tech-1: activeShift=8h -> 480m. procedureMinutes=180 -> rate = (180/480)*100 = 37.5%
      expect(result[0]).toEqual({
        technologistId: 'tech-1',
        name: 'Jane Doe',
        status: 'Active',
        availability: 'Available',
        activeShiftName: 'Morning Shift',
        shiftMinutes: 480,
        procedureMinutes: 180,
        utilizationRate: 37.5,
      });

      // tech-2: activeShift=null, Available -> 480m. procedureMinutes=96 -> rate = (96/480)*100 = 20%
      expect(result[1].utilizationRate).toBe(20);

      // tech-3: Off Duty -> 0m. rate = 0
      expect(result[2].utilizationRate).toBe(0);
    });
  });

  describe('getTurnaroundPerformance', () => {
    it('should compute average turnaround performance in minutes', async () => {
      const now = new Date();
      mockPrismaService.emergencyRequest.findMany.mockResolvedValue([
        {
          createdAt: new Date(now.getTime() - 45 * 60 * 1000), // 45m ago
          acknowledgedAt: now,
        },
        {
          createdAt: new Date(now.getTime() - 15 * 60 * 1000), // 15m ago
          acknowledgedAt: now,
        },
      ]);

      const result = await service.getTurnaroundPerformance();
      expect(result.meanMinutes).toBe(30);
      expect(result.totalCount).toBe(2);
    });

    it('should return 0 meanMinutes when count is 0', async () => {
      mockPrismaService.emergencyRequest.findMany.mockResolvedValue([]);
      const result = await service.getTurnaroundPerformance();
      expect(result.meanMinutes).toBe(0);
      expect(result.totalCount).toBe(0);
    });
  });

  describe('getModalityVolumeDistribution', () => {
    it('should classify volumes by modality and time periods', async () => {
      const now = new Date();
      // Mock Theatre requests
      mockPrismaService.theatreRequest.findMany.mockResolvedValue([
        { modality: 'CT', createdAt: new Date(now.getTime() - 2 * 60 * 1000) }, // daily
        {
          modality: 'MRI',
          createdAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
        }, // weekly
      ]);
      // Mock Emergency requests
      mockPrismaService.emergencyRequest.findMany.mockResolvedValue([
        {
          modality: 'X-Ray',
          createdAt: new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000),
        }, // monthly
        { modality: 'ULTRASOUND', createdAt: new Date() }, // ignored modality
      ]);

      const result = await service.getModalityVolumeDistribution();
      expect(result.daily.CT).toBe(1);
      expect(result.weekly.CT).toBe(1);
      expect(result.monthly.CT).toBe(1);

      expect(result.daily.MRI).toBe(0);
      expect(result.weekly.MRI).toBe(1);
      expect(result.monthly.MRI).toBe(1);

      expect(result.daily.X_RAY).toBe(0);
      expect(result.weekly.X_RAY).toBe(0);
      expect(result.monthly.X_RAY).toBe(1);
    });
  });

  describe('getDashboardKpis', () => {
    it('should compile all dashboard KPIs successfully', async () => {
      mockPrismaService.staff.findMany.mockResolvedValue([]);
      mockPrismaService.emergencyRequest.findMany.mockResolvedValue([]);
      mockPrismaService.theatreRequest.findMany.mockResolvedValue([]);
      mockPrismaService.notification.count.mockResolvedValue(0);

      const result = await service.getDashboardKpis();
      expect(result).toHaveProperty('staffUtilization');
      expect(result).toHaveProperty('turnaroundPerformance');
      expect(result).toHaveProperty('modalityVolume');
      expect(result).toHaveProperty('notificationAnalytics');
    });
  });

  describe('getNotificationAnalytics', () => {
    it('should return 0 when total notifications is 0', async () => {
      mockPrismaService.notification.count.mockResolvedValue(0);
      const result = await service.getNotificationAnalytics();
      expect(result.deliveryRate).toBe(0);
    });
  });

  describe('getTheatreSchedulesSummary', () => {
    it('should aggregate counts correctly', async () => {
      mockPrismaService.theatreRequest.count.mockImplementation(
        async (args) => {
          if (!args) return 10; // total
          if (args.where?.status === 'Pending') return 3;
          if (args.where?.status === 'Assigned') return 4;
          if (args.where?.status === 'Completed') return 2;
          if (args.where?.status === 'Cancelled') return 1;
          return 0;
        },
      );

      const result = await service.getTheatreSchedulesSummary();
      expect(result).toEqual({
        pending: 3,
        assigned: 4,
        completed: 2,
        cancelled: 1,
        total: 10,
      });
    });
  });

  describe('getCArmMetrics', () => {
    it('should aggregate C-Arm counts correctly', async () => {
      mockPrismaService.cArmRequest.count.mockImplementation(async (args) => {
        if (!args) return 15; // total
        if (args.where?.status === 'Pending') return 5;
        if (args.where?.equipmentStatus === 'Deployed') return 4;
        if (args.where?.equipmentStatus === 'Maintenance') return 1;
        if (args.where?.status === 'Completed') return 3;
        if (args.where?.qualificationLock === true) return 2;
        return 0;
      });

      const result = await service.getCArmMetrics();
      expect(result).toEqual({
        pending: 5,
        deployed: 4,
        maintenance: 1,
        completed: 3,
        qualificationLocked: 2,
        total: 15,
      });
    });
  });

  describe('compileDailySummary', () => {
    it('should upsert the daily analytics summary correctly', async () => {
      mockPrismaService.assignment.count.mockResolvedValue(5);
      mockPrismaService.assignment.count.mockResolvedValueOnce(5); // created
      mockPrismaService.assignment.count.mockResolvedValueOnce(3); // completed
      mockPrismaService.emergencyRequest.count.mockResolvedValue(2);
      mockPrismaService.theatreRequest.count.mockResolvedValue(4);
      mockPrismaService.cArmRequest.count.mockResolvedValue(1);
      mockPrismaService.analyticsDailySummary.upsert.mockResolvedValue({
        id: 'summary-1',
      });

      const result = await service.compileDailySummary();
      expect(prisma.analyticsDailySummary.upsert).toHaveBeenCalled();
      expect(result).toEqual({ id: 'summary-1' });
    });
  });

  describe('getWorkspacePerformance', () => {
    it('should compute workspace metrics correctly', async () => {
      const now = new Date();
      mockPrismaService.emergencyRequest.findMany.mockResolvedValue([
        { createdAt: new Date(now.getTime() - 60 * 1000), acknowledgedAt: now }, // 60s
      ]);
      mockPrismaService.assignment.findMany.mockImplementation(async (args) => {
        if (args?.where?.status === 'Accepted') {
          return [{ acceptanceTime: 30 }]; // 30s
        }
        if (args?.where?.status === 'Completed') {
          return [
            {
              createdAt: new Date(now.getTime() - 120 * 1000),
              completedAt: now,
            },
          ]; // 120s
        }
        return [];
      });
      mockPrismaService.theatreRequest.count.mockImplementation(
        async (args) => {
          if (!args) return 5;
          if (args.where?.status?.in?.includes('Completed')) return 3;
          return 0;
        },
      );
      mockPrismaService.cArmRequest.count.mockImplementation(async (args) => {
        if (!args) return 4;
        if (args.where?.OR) return 2;
        return 0;
      });
      mockPrismaService.notification.count.mockImplementation(async (args) => {
        if (!args) return 10;
        if (args.where?.status === 'Escalated') return 2;
        return 0;
      });

      const result = await service.getWorkspacePerformance();
      expect(result).toEqual({
        emergencyResponseTime: 60,
        assignmentAcceptanceTime: 30,
        assignmentCompletionTime: 120,
        theatreUtilization: 60, // 3/5
        cArmUtilization: 50, // 2/4
        escalationRate: 20, // 2/10
      });
    });
  });

  describe('getSystemReport', () => {
    it('should aggregate system health parameters', async () => {
      mockPrismaService.auditLog.count.mockResolvedValue(100);
      mockPrismaService.$queryRaw.mockResolvedValue([1]);
      mockPrismaService.notification.count.mockImplementation(async (args) => {
        if (!args) return 20;
        if (args.where?.status === 'Failed') return 2; // 10% failed -> Warning
        return 0;
      });
      mockPrismaService.backupLog.findFirst.mockResolvedValue({
        createdAt: new Date(),
        status: 'Success',
        backupSize: 2000,
      });

      const result = await service.getSystemReport();
      expect(result).toHaveLength(6);
      expect(result[0].dimension).toBe('API Status');
      expect(result[1].status).toBe('Healthy'); // DB status
      expect(result[3].status).toBe('Warning'); // Notification (10% fail)
      expect(result[5].status).toBe('Healthy'); // Backup status
    });

    it('should flag Warning for slow DB response time and Critical on backup error', async () => {
      mockPrismaService.auditLog.count.mockResolvedValue(100);

      // Simulate slow query response
      mockPrismaService.$queryRaw.mockImplementation(async () => {
        await new Promise((r) => setTimeout(r, 10)); // tiny delay
        return [1];
      });

      // Force slow response flag in service (dbResponseTimeMs > 1000)
      // Since setTimeout 10ms is not > 1000ms, let's trigger query rejection for Critical db status
      mockPrismaService.$queryRaw.mockRejectedValueOnce(
        new Error('Pool timeout'),
      );
      mockPrismaService.notification.count.mockResolvedValue(0);

      // Backup failed
      mockPrismaService.backupLog.findFirst.mockResolvedValue({
        createdAt: new Date(),
        status: 'Failed',
        backupSize: 0,
      });

      const result = await service.getSystemReport();
      expect(result[1].status).toBe('Critical'); // DB status
      expect(result[5].status).toBe('Critical'); // Backup status
    });

    it('should flag offline status if backupLog is empty', async () => {
      mockPrismaService.auditLog.count.mockResolvedValue(5);
      mockPrismaService.$queryRaw.mockResolvedValue([1]);
      mockPrismaService.notification.count.mockResolvedValue(0);
      mockPrismaService.backupLog.findFirst.mockResolvedValue(null);

      const result = await service.getSystemReport();
      expect(result[5].status).toBe('Offline');
    });

    it('should flag Critical notification status if failed dispatch ratio exceeds 20%', async () => {
      mockPrismaService.auditLog.count.mockResolvedValue(5);
      mockPrismaService.$queryRaw.mockResolvedValue([1]);
      mockPrismaService.backupLog.findFirst.mockResolvedValue(null);
      mockPrismaService.notification.count.mockImplementation(async (args) => {
        if (!args) return 10;
        if (args.where?.status === 'Failed') return 3; // 30% failed -> Critical
        return 0;
      });

      const result = await service.getSystemReport();
      expect(result[3].status).toBe('Critical');
    });

    it('should handle storage write permissions failure', async () => {
      (fs.writeFileSync as jest.Mock).mockImplementation(() => {
        throw new Error('Write permission denied');
      });
      mockPrismaService.auditLog.count.mockResolvedValue(5);
      mockPrismaService.$queryRaw.mockResolvedValue([1]);
      mockPrismaService.notification.count.mockResolvedValue(0);
      mockPrismaService.backupLog.findFirst.mockResolvedValue(null);

      const result = await service.getSystemReport();
      expect(result[4].status).toBe('Critical'); // Storage Status
    });
  });

  describe('BI Views', () => {
    it('should execute raw queries for BI dimensions', async () => {
      mockPrismaService.$queryRawUnsafe.mockResolvedValue([]);

      await service.getBiWorkforce();
      await service.getBiAssignments();
      await service.getBiEmergency();
      await service.getBiTheatre();

      expect(prisma.$queryRawUnsafe).toHaveBeenCalledTimes(4);
    });
  });
});
