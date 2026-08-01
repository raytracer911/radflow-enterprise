import { Test, TestingModule } from '@nestjs/testing';
import { ReportService } from './report.service';
import { PrismaService } from '../prisma/prisma.service';
import { KpiEngineService } from '../analytics/kpi-engine.service';
import { NotFoundException } from '@nestjs/common';
import * as fs from 'fs';

jest.mock('fs', () => {
  const originalFs = jest.requireActual('fs');
  let mockExists = true;
  return {
    ...originalFs,
    __setExistsMock: (val: boolean) => {
      mockExists = val;
    },
    existsSync: jest.fn().mockImplementation((p: string) => {
      if (p.includes('stored_reports') || p.includes('report_')) {
        return mockExists;
      }
      return originalFs.existsSync(p);
    }),
    writeFileSync: jest.fn(),
    unlinkSync: jest.fn(),
    mkdirSync: jest.fn(),
  };
});

describe('ReportService', () => {
  let service: ReportService;
  let prisma: PrismaService;
  let kpiEngine: KpiEngineService;

  const mockPrismaService = {
    user: {
      findFirst: jest.fn(),
    },
    shift: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    assignment: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    emergencyRequest: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    theatreRequest: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    report: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      delete: jest.fn(),
    },
  };

  const mockKpiEngine = {
    calculateKpis: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    (fs as any).__setExistsMock(true);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: KpiEngineService, useValue: mockKpiEngine },
      ],
    }).compile();

    service = module.get<ReportService>(ReportService);
    prisma = module.get<PrismaService>(PrismaService);
    kpiEngine = module.get<KpiEngineService>(KpiEngineService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('onModuleInit', () => {
    it('should initialize report directory', () => {
      (fs as any).__setExistsMock(false);
      service.onModuleInit();
      expect(fs.mkdirSync).toHaveBeenCalled();
    });
  });

  describe('compileReport', () => {
    it('should compile report and save to report table', async () => {
      mockPrismaService.user.findFirst.mockResolvedValue({ id: 'admin-uuid' });
      mockPrismaService.report.create.mockResolvedValue({
        id: 'report-1',
        name: 'Report 1',
      });

      const result = await service.compileReport('Custom Report');
      expect(prisma.report.create).toHaveBeenCalled();
      expect(result.id).toBe('report-1');
    });
  });

  describe('findAll', () => {
    it('should return list of reports', async () => {
      mockPrismaService.report.findMany.mockResolvedValue([{ id: 'report-1' }]);
      const result = await service.findAll();
      expect(result).toEqual([{ id: 'report-1' }]);
    });
  });

  describe('findOne', () => {
    it('should return single report', async () => {
      mockPrismaService.report.findUnique.mockResolvedValue({ id: 'report-1' });
      const result = await service.findOne('report-1');
      expect(result).toEqual({ id: 'report-1' });
    });

    it('should throw NotFoundException if report not found', async () => {
      mockPrismaService.report.findUnique.mockResolvedValue(null);
      await expect(service.findOne('missing-report')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('generateScheduledReport', () => {
    const mockKpiData = {
      workforce: {
        totalStaff: 10,
        activeStaff: 8,
        onLeaveStaff: 2,
        shiftCompliance: 90,
        assignmentLoad: 80,
      },
      assignment: {
        assignmentsCreated: 20,
        assignmentsAccepted: 18,
        assignmentsRejected: 2,
        assignmentsCompleted: 15,
        assignmentSuccessRate: 75,
      },
      emergency: {
        emergencyTotalCount: 5,
        emergencyAvgResponseTime: 4.5,
        emergencyEscalationRate: 10,
        emergencyAvgCompletionTime: 30,
      },
      theatre: {
        theatreCasesScheduled: 4,
        theatreDelayedProcedures: 1,
        theatreCancelledProcedures: 0,
        theatreUtilizationPercentage: 70,
        carmUtilizationPercentage: 65,
      },
      security: {
        notificationsDelivered: 50,
        userLogins: 15,
        failedLogins: 1,
        permissionViolations: 0,
      },
    };

    beforeEach(() => {
      mockKpiEngine.calculateKpis.mockResolvedValue(mockKpiData);
      mockPrismaService.user.findFirst.mockResolvedValue({ id: 'admin-uuid' });
    });

    it('should generate PDF format scheduled report', async () => {
      mockPrismaService.report.create.mockResolvedValue({
        id: 'rep-pdf',
        name: 'Daily PDF',
      });

      const result = await service.generateScheduledReport('Daily', 'pdf');
      expect(kpiEngine.calculateKpis).toHaveBeenCalled();
      expect(fs.writeFileSync).toHaveBeenCalled();
      expect(prisma.report.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            reportName: expect.stringContaining('.pdf'),
          }),
        }),
      );
      expect(result.id).toBe('rep-pdf');
    });

    it('should generate XLSX format scheduled report', async () => {
      mockPrismaService.report.create.mockResolvedValue({
        id: 'rep-xlsx',
        name: 'Weekly XLSX',
      });

      const result = await service.generateScheduledReport('Weekly', 'xlsx');
      expect(fs.writeFileSync).toHaveBeenCalled();
      expect(prisma.report.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            reportName: expect.stringContaining('.xlsx'),
          }),
        }),
      );
      expect(result.id).toBe('rep-xlsx');
    });

    it('should generate CSV format scheduled report', async () => {
      mockPrismaService.report.create.mockResolvedValue({
        id: 'rep-csv',
        name: 'Monthly CSV',
      });

      const result = await service.generateScheduledReport('Monthly', 'csv');
      expect(fs.writeFileSync).toHaveBeenCalled();
      expect(prisma.report.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            reportName: expect.stringContaining('.csv'),
          }),
        }),
      );
      expect(result.id).toBe('rep-csv');
    });
  });

  describe('cron triggers', () => {
    it('should execute daily, weekly, and monthly report crons', async () => {
      jest
        .spyOn(service, 'generateScheduledReport')
        .mockResolvedValue({ id: 'cron-run' } as any);

      await service.handleDailyReportCron();
      expect(service.generateScheduledReport).toHaveBeenCalledWith(
        'Daily',
        'pdf',
      );
      expect(service.generateScheduledReport).toHaveBeenCalledWith(
        'Daily',
        'xlsx',
      );
      expect(service.generateScheduledReport).toHaveBeenCalledWith(
        'Daily',
        'csv',
      );

      await service.handleWeeklyReportCron();
      expect(service.generateScheduledReport).toHaveBeenCalledWith(
        'Weekly',
        'pdf',
      );

      await service.handleMonthlyReportCron();
      expect(service.generateScheduledReport).toHaveBeenCalledWith(
        'Monthly',
        'pdf',
      );
    });
  });

  describe('findAllPaginated', () => {
    it('should return paginated list of reports with filters and sorting', async () => {
      mockPrismaService.report.findMany.mockResolvedValue([
        { id: 'rep-1', name: 'Daily report' },
      ]);
      mockPrismaService.report.count.mockResolvedValue(1);

      const result = await service.findAllPaginated(
        1,
        10,
        'daily',
        'createdAt:desc',
      );
      expect(prisma.report.findMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { name: { contains: 'daily', mode: 'insensitive' } },
            { reportType: { contains: 'daily', mode: 'insensitive' } },
          ],
        },
        skip: 0,
        take: 10,
        orderBy: { createdAt: 'desc' },
        select: expect.any(Object),
      });
      expect(result.meta.total).toBe(1);
      expect(result.reports).toHaveLength(1);
    });
  });

  describe('remove', () => {
    it('should remove report entry and delete corresponding disk file', async () => {
      mockPrismaService.report.findUnique.mockResolvedValue({
        id: 'rep-1',
        filePath: 'stored_reports/rep-1.pdf',
      });
      mockPrismaService.report.delete.mockResolvedValue({
        id: 'rep-1',
        name: 'Deleted Report',
      });

      const result = await service.remove('rep-1');
      expect(fs.unlinkSync).toHaveBeenCalled();
      expect(prisma.report.delete).toHaveBeenCalledWith({
        where: { id: 'rep-1' },
        select: { id: true, name: true },
      });
      expect(result.id).toBe('rep-1');
    });
  });
});
