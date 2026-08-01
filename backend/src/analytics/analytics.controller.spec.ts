import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { KpiEngineService } from './kpi-engine.service';

describe('AnalyticsController', () => {
  let controller: AnalyticsController;
  let service: AnalyticsService;
  let kpiEngineService: KpiEngineService;

  const mockAnalyticsService = {
    getDashboardKpis: jest.fn(),
    getStaffUtilization: jest.fn(),
    getTurnaroundPerformance: jest.fn(),
    getTheatreSchedulesSummary: jest.fn(),
    getCArmMetrics: jest.fn(),
    getWorkspacePerformance: jest.fn(),
  };

  const mockKpiEngineService = {
    calculateKpis: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [
        {
          provide: AnalyticsService,
          useValue: mockAnalyticsService,
        },
        {
          provide: KpiEngineService,
          useValue: mockKpiEngineService,
        },
      ],
    }).compile();

    controller = module.get<AnalyticsController>(AnalyticsController);
    service = module.get<AnalyticsService>(AnalyticsService);
    kpiEngineService = module.get<KpiEngineService>(KpiEngineService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getKpis', () => {
    it('should invoke calculateKpis from KpiEngineService', async () => {
      const mockResult = { workforce: {} };
      mockKpiEngineService.calculateKpis.mockResolvedValue(mockResult);
      const req = { user: { sub: 'user-id', role: 'Supervisor' } };
      const query = { preset: 'previous-day' };
      const result = await controller.getKpis(req, query);
      expect(result).toEqual(mockResult);
      expect(kpiEngineService.calculateKpis).toHaveBeenCalledWith(
        req.user,
        query,
      );
    });
  });

  describe('getDashboardKpis', () => {
    it('should invoke getDashboardKpis service', async () => {
      mockAnalyticsService.getDashboardKpis.mockResolvedValue({});
      const result = await controller.getDashboardKpis();
      expect(result).toEqual({});
      expect(service.getDashboardKpis).toHaveBeenCalled();
    });
  });

  describe('getStaffUtilization', () => {
    it('should invoke getStaffUtilization service', async () => {
      mockAnalyticsService.getStaffUtilization.mockResolvedValue([]);
      const result = await controller.getStaffUtilization();
      expect(result).toEqual([]);
      expect(service.getStaffUtilization).toHaveBeenCalled();
    });
  });

  describe('getTurnaroundPerformance', () => {
    it('should invoke getTurnaroundPerformance service', async () => {
      mockAnalyticsService.getTurnaroundPerformance.mockResolvedValue({});
      const result = await controller.getTurnaroundPerformance();
      expect(result).toEqual({});
      expect(service.getTurnaroundPerformance).toHaveBeenCalled();
    });
  });

  describe('getTheatreSchedulesSummary', () => {
    it('should invoke getTheatreSchedulesSummary service', async () => {
      mockAnalyticsService.getTheatreSchedulesSummary.mockResolvedValue({
        pending: 1,
      });
      const result = await controller.getTheatreSchedulesSummary();
      expect(result).toEqual({ pending: 1 });
      expect(service.getTheatreSchedulesSummary).toHaveBeenCalled();
    });
  });

  describe('getCArmMetrics', () => {
    it('should invoke getCArmMetrics service', async () => {
      mockAnalyticsService.getCArmMetrics.mockResolvedValue({ total: 5 });
      const result = await controller.getCArmMetrics();
      expect(result).toEqual({ total: 5 });
      expect(service.getCArmMetrics).toHaveBeenCalled();
    });
  });

  describe('getWorkspacePerformance', () => {
    it('should invoke getWorkspacePerformance service', async () => {
      const mockPerf = { emergencyResponseTime: 120 };
      mockAnalyticsService.getWorkspacePerformance.mockResolvedValue(mockPerf);
      const result = await controller.getWorkspacePerformance();
      expect(result).toEqual(mockPerf);
      expect(service.getWorkspacePerformance).toHaveBeenCalled();
    });
  });
});
