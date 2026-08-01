import { Test, TestingModule } from '@nestjs/testing';
import { ExportController } from './export.controller';
import { ExportService } from './export.service';
import * as express from 'express';

describe('ExportController', () => {
  let controller: ExportController;
  let service: ExportService;

  const mockExportService = {
    generateExport: jest.fn(),
  };

  const mockResponse = {
    set: jest.fn(),
    end: jest.fn(),
  } as unknown as express.Response;

  const mockRequest = {
    user: {
      id: 'user-123',
      username: 'testuser',
      role: { name: 'Supervisor' },
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ExportController],
      providers: [{ provide: ExportService, useValue: mockExportService }],
    }).compile();

    controller = module.get<ExportController>(ExportController);
    service = module.get<ExportService>(ExportService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('exportReport', () => {
    it('should call generateExport and stream back the file buffer', async () => {
      const mockResult = {
        mimeType: 'application/pdf',
        filename: 'report.pdf',
        buffer: Buffer.from('mock pdf data'),
      };
      mockExportService.generateExport.mockResolvedValue(mockResult);

      const query = {
        category: 'workforce' as const,
        startDate: '2026-01-01',
        endDate: '2026-01-02',
        format: 'pdf' as any,
      };
      await controller.exportReport(mockRequest, query, mockResponse);

      expect(service.generateExport).toHaveBeenCalledWith(
        mockRequest.user,
        query,
      );
      expect(mockResponse.set).toHaveBeenCalledWith({
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="report.pdf"',
        'Content-Length': mockResult.buffer.length.toString(),
      });
      expect(mockResponse.end).toHaveBeenCalledWith(mockResult.buffer);
    });
  });
});
