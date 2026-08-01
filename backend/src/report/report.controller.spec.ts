import { Test, TestingModule } from '@nestjs/testing';
import { ReportController } from './report.controller';
import { ReportService } from './report.service';
import { NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('fs', () => {
  const originalFs = jest.requireActual('fs');
  return {
    ...originalFs,
    existsSync: jest.fn(),
  };
});

describe('ReportController', () => {
  let controller: ReportController;
  let service: ReportService;

  const mockReportService = {
    findAllPaginated: jest.fn(),
    compileReport: jest.fn(),
    generateScheduledReport: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
  };

  const mockResponse = {
    setHeader: jest.fn(),
    send: jest.fn(),
    sendFile: jest.fn(),
  } as any;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReportController],
      providers: [
        {
          provide: ReportService,
          useValue: mockReportService,
        },
      ],
    }).compile();

    controller = module.get<ReportController>(ReportController);
    service = module.get<ReportService>(ReportService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should invoke findAllPaginated service', async () => {
      mockReportService.findAllPaginated.mockResolvedValue({ reports: [] });
      const result = await controller.findAll({ page: 1, limit: 20 });
      expect(result).toEqual({ reports: [] });
      expect(service.findAllPaginated).toHaveBeenCalledWith(
        1,
        20,
        undefined,
        undefined,
      );
    });
  });

  describe('generate', () => {
    it('should invoke compileReport service', async () => {
      mockReportService.compileReport.mockResolvedValue({ id: 'report-uuid' });
      const result = await controller.generate({ name: 'custom' });
      expect(result).toEqual({ id: 'report-uuid' });
      expect(service.compileReport).toHaveBeenCalledWith('custom');
    });
  });

  describe('triggerScheduled', () => {
    it('should trigger scheduled report generation', async () => {
      mockReportService.generateScheduledReport.mockResolvedValue({
        id: 'report-123',
      });
      const result = await controller.triggerScheduled({
        type: 'Daily',
        format: 'pdf',
      });
      expect(result).toEqual({ id: 'report-123' });
      expect(service.generateScheduledReport).toHaveBeenCalledWith(
        'Daily',
        'pdf',
      );
    });
  });

  describe('findOne', () => {
    it('should invoke findOne service', async () => {
      mockReportService.findOne.mockResolvedValue({
        id: 'report-uuid',
        name: 'report',
      });
      const result = await controller.findOne('report-uuid');
      expect(result).toEqual({ id: 'report-uuid', name: 'report' });
      expect(service.findOne).toHaveBeenCalledWith('report-uuid');
    });
  });

  describe('remove', () => {
    it('should invoke remove service', async () => {
      mockReportService.remove.mockResolvedValue({ id: 'report-uuid' });
      const result = await controller.remove('report-uuid');
      expect(result).toEqual({ id: 'report-uuid' });
      expect(service.remove).toHaveBeenCalledWith('report-uuid');
    });
  });

  describe('download', () => {
    it('should stream back the dataPayload as a JSON file', async () => {
      const mockReport = {
        id: 'rep-uuid-123',
        name: 'Daily trauma report',
        reportName: 'Daily_Trauma_Report.json',
        dataPayload: '{"data": "mock"}',
      };
      mockReportService.findOne.mockResolvedValue(mockReport);

      await controller.download('rep-uuid-123', mockResponse);

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'application/json',
      );
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        expect.stringContaining('rep-uuid-123'),
      );
      expect(mockResponse.send).toHaveBeenCalledWith(mockReport.dataPayload);
    });
  });

  describe('downloadFile', () => {
    it('should throw NotFoundException if no filePath is registered', async () => {
      mockReportService.findOne.mockResolvedValue({
        id: 'rep-1',
        filePath: null,
      });

      await expect(
        controller.downloadFile('rep-1', mockResponse),
      ).rejects.toThrow(
        new NotFoundException(
          'Binary file path not registered for this report',
        ),
      );
    });

    it('should throw NotFoundException if physical file does not exist', async () => {
      mockReportService.findOne.mockResolvedValue({
        id: 'rep-1',
        filePath: 'missing.pdf',
      });
      (fs.existsSync as jest.Mock).mockReturnValue(false);

      await expect(
        controller.downloadFile('rep-1', mockResponse),
      ).rejects.toThrow(
        new NotFoundException(
          'Physical report file not found on server storage',
        ),
      );
    });

    it('should send the binary file with correct content type', async () => {
      const mockReport = {
        id: 'rep-1',
        filePath: 'stored_reports/report_daily.xlsx',
        reportName: 'report_daily.xlsx',
      };
      mockReportService.findOne.mockResolvedValue(mockReport);
      (fs.existsSync as jest.Mock).mockReturnValue(true);

      await controller.downloadFile('rep-1', mockResponse);

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        'attachment; filename="report_daily.xlsx"',
      );
      expect(mockResponse.sendFile).toHaveBeenCalledWith(
        path.resolve(process.cwd(), mockReport.filePath),
      );
    });

    it('should handle pdf content type', async () => {
      const mockReport = {
        id: 'rep-1',
        filePath: 'stored_reports/report_daily.pdf',
        reportName: 'report_daily.pdf',
      };
      mockReportService.findOne.mockResolvedValue(mockReport);
      (fs.existsSync as jest.Mock).mockReturnValue(true);

      await controller.downloadFile('rep-1', mockResponse);
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'application/pdf',
      );
    });

    it('should handle csv content type', async () => {
      const mockReport = {
        id: 'rep-1',
        filePath: 'stored_reports/report_daily.csv',
        reportName: 'report_daily.csv',
      };
      mockReportService.findOne.mockResolvedValue(mockReport);
      (fs.existsSync as jest.Mock).mockReturnValue(true);

      await controller.downloadFile('rep-1', mockResponse);
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'text/csv',
      );
    });
  });

  describe('compile', () => {
    it('should invoke compileReport legacy wrap', async () => {
      mockReportService.compileReport.mockResolvedValue({ id: 'report-uuid' });
      const result = await controller.compile({ name: 'legacy' });
      expect(result).toEqual({ id: 'report-uuid' });
      expect(service.compileReport).toHaveBeenCalledWith('legacy');
    });
  });
});
