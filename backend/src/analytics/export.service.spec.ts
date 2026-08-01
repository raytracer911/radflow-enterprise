import { Test, TestingModule } from '@nestjs/testing';
import { ExportService, ExportQueryDto } from './export.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ForbiddenException, BadRequestException } from '@nestjs/common';

describe('ExportService', () => {
  let service: ExportService;
  let prisma: PrismaService;
  let auditService: AuditService;

  const mockPrismaService = {
    staff: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    assignment: {
      findMany: jest.fn(),
    },
    emergencyRequest: {
      findMany: jest.fn(),
    },
    theatreRequest: {
      findMany: jest.fn(),
    },
    auditLog: {
      findMany: jest.fn(),
    },
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({ id: 'audit-1' }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExportService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<ExportService>(ExportService);
    prisma = module.get<PrismaService>(PrismaService);
    auditService = module.get<AuditService>(AuditService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('RBAC Export Protection Limits', () => {
    it('should throw ForbiddenException if user role is Staff', async () => {
      const user = { role: 'Staff', sub: 'user-staff' };
      const query: ExportQueryDto = { category: 'workforce', format: 'csv' };

      await expect(service.generateExport(user, query)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw ForbiddenException if Supervisor requests audit category', async () => {
      const user = { role: 'Supervisor', sub: 'user-super' };
      const query: ExportQueryDto = { category: 'audit', format: 'csv' };

      await expect(service.generateExport(user, query)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw ForbiddenException if Supervisor queries department different from theirs', async () => {
      const user = { role: 'Supervisor', sub: 'user-super' };
      const query: ExportQueryDto = {
        category: 'workforce',
        format: 'csv',
        departmentId: 'other-dept',
      };

      mockPrismaService.staff.findFirst.mockResolvedValue({
        departmentId: 'my-dept',
      });

      await expect(service.generateExport(user, query)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should allow Supervisor to query their own department', async () => {
      const user = {
        role: 'Supervisor',
        sub: 'user-super',
        username: 'supervisor1',
      };
      const query: ExportQueryDto = {
        category: 'workforce',
        format: 'csv',
        departmentId: 'my-dept',
      };

      mockPrismaService.staff.findFirst.mockResolvedValue({
        departmentId: 'my-dept',
      });
      mockPrismaService.staff.findMany.mockResolvedValue([]);

      const res = await service.generateExport(user, query);
      expect(res).toBeDefined();
      expect(res.mimeType).toBe('text/csv');
      expect(mockAuditService.logEvent).toHaveBeenCalledWith(
        'EXPORT_GENERATED',
        user.sub,
        expect.objectContaining({ exportType: 'CSV' }),
        expect.any(String),
      );
    });

    it('should allow Administrator to query audit category across any department', async () => {
      const user = {
        role: 'Administrator',
        sub: 'user-admin',
        username: 'admin1',
      };
      const query: ExportQueryDto = { category: 'audit', format: 'csv' };

      mockPrismaService.auditLog.findMany.mockResolvedValue([]);

      const res = await service.generateExport(user, query);
      expect(res).toBeDefined();
      expect(res.mimeType).toBe('text/csv');
      expect(mockAuditService.logEvent).toHaveBeenCalledWith(
        'EXPORT_GENERATED',
        user.sub,
        expect.objectContaining({ exportType: 'CSV' }),
        expect.any(String),
      );
    });
  });

  describe('Formats and Category Serializations', () => {
    const adminUser = {
      role: 'Administrator',
      sub: 'admin-id',
      username: 'admin',
    };

    it('should serialize workforce category as Excel (xlsx)', async () => {
      const query: ExportQueryDto = { category: 'workforce', format: 'xlsx' };

      mockPrismaService.staff.findMany.mockResolvedValue([
        {
          id: 'staff-1',
          firstName: 'John',
          lastName: 'Doe',
          email: 'john@radflow.com',
          employeeNumber: 'EMP-01',
          status: 'Active',
          availability: 'Available',
          department: { name: 'Radiology' },
          staffQualifications: [{ qualification: { name: 'CT' } }],
          assignments: [],
        },
      ]);

      const res = await service.generateExport(adminUser, query);
      expect(res.mimeType).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(res.filename).toContain('workforce_report');
      expect(res.buffer).toBeInstanceOf(Buffer);
    });

    it('should serialize emergency category as PDF', async () => {
      const query: ExportQueryDto = { category: 'emergency', format: 'pdf' };

      mockPrismaService.emergencyRequest.findMany.mockResolvedValue([
        {
          id: 'er-1',
          patientIdentifier: 'PT-99',
          modality: 'CT',
          triagePriority: 'Critical',
          location: 'Bay 1',
          status: 'Pending',
          acknowledgedAt: null,
          createdAt: new Date(),
        },
      ]);

      const res = await service.generateExport(adminUser, query);
      expect(res.mimeType).toBe('application/pdf');
      expect(res.filename).toContain('emergency_report');
      expect(res.buffer).toBeInstanceOf(Buffer);
    });

    it('should serialize theatre category as CSV', async () => {
      const query: ExportQueryDto = { category: 'theatre', format: 'csv' };

      mockPrismaService.theatreRequest.findMany.mockResolvedValue([
        {
          id: 'th-1',
          patientIdentifier: 'PT-100',
          procedureName: 'Knee Scope',
          theatreRoom: 'Room 3',
          scheduledDatetime: new Date(),
          durationMinutes: 45,
          status: 'Scheduled',
          cArmRequired: true,
          cArmRequests: [],
          assignment: null,
        },
      ]);

      const res = await service.generateExport(adminUser, query);
      expect(res.mimeType).toBe('text/csv');
      expect(res.filename).toContain('theatre_report');
      expect(res.buffer).toBeInstanceOf(Buffer);
    });
  });
});
