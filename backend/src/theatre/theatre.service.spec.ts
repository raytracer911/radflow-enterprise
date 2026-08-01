import { Test, TestingModule } from '@nestjs/testing';
import { TheatreService } from './theatre.service';
import { PrismaService } from '../prisma/prisma.service';
import { IntegrationService } from '../integration/integration.service';
import { AuditService } from '../audit/audit.service';
import { AppGateway } from '../websocket/app.gateway';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('TheatreService', () => {
  let service: TheatreService;
  let prisma: PrismaService;

  const mockPrismaService = {
    $transaction: jest.fn().mockImplementation((cb) => cb(mockPrismaService)),
    user: {
      findFirst: jest.fn(),
    },
    modality: {
      findUnique: jest.fn(),
    },
    theatreRequest: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    cArmRequest: {
      create: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
      update: jest.fn(),
      findUnique: jest.fn(),
    },
    staff: {
      update: jest.fn(),
    },
    assignment: {
      update: jest.fn(),
      findUnique: jest.fn(),
    },
  };

  const mockIntegrationService = {
    syncWithRIS: jest.fn().mockResolvedValue(null),
    dispatchHL7Event: jest.fn().mockResolvedValue(null),
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue(null),
  };

  const mockAppGateway = {
    broadcast: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TheatreService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: IntegrationService, useValue: mockIntegrationService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: AppGateway, useValue: mockAppGateway },
      ],
    }).compile();

    service = module.get<TheatreService>(TheatreService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create a theatre request and automatically transactionally trigger C-Arm request creation if cArmRequired is true', async () => {
      const mockAdmin = { id: 'admin-uuid' };
      mockPrismaService.user.findFirst.mockResolvedValue(mockAdmin);
      mockPrismaService.modality.findUnique.mockResolvedValue({
        id: 'modality-uuid',
      });

      const createdRequest = {
        id: 'theatre-req-uuid',
        patientId: 'PAT-123',
        location: 'OR-1',
        scheduledTime: new Date(),
        modality: 'XR',
        durationMinutes: 60,
        status: 'Scheduled',
        countdownAlertFired: false,
        procedureName: 'Appendectomy',
        theatreRoom: 'OR-1',
        scheduledDatetime: new Date(),
        requestingUserId: 'admin-uuid',
        modalityId: 'modality-uuid',
        cArmRequired: true,
      };

      mockPrismaService.theatreRequest.create.mockResolvedValue(createdRequest);

      const result = await service.create({
        patientId: 'PAT-123',
        procedureName: 'Appendectomy',
        theatreRoom: 'OR-1',
        scheduledDatetime: new Date().toISOString(),
        durationMinutes: 60,
        cArmRequired: true,
      });

      expect(result).toBeDefined();
      expect(result.id).toBe('theatre-req-uuid');
      expect(mockPrismaService.theatreRequest.create).toHaveBeenCalled();
      expect(mockPrismaService.cArmRequest.create).toHaveBeenCalled();
      expect(mockIntegrationService.syncWithRIS).toHaveBeenCalledWith(
        'theatre',
        createdRequest,
      );
    });

    it('should not create a C-Arm request if cArmRequired is false', async () => {
      const mockAdmin = { id: 'admin-uuid' };
      mockPrismaService.user.findFirst.mockResolvedValue(mockAdmin);
      mockPrismaService.modality.findUnique.mockResolvedValue({
        id: 'modality-uuid',
      });

      const createdRequest = {
        id: 'theatre-req-uuid2',
        procedureName: 'Knee Scope',
        theatreRoom: 'OR-2',
        scheduledDatetime: new Date(),
        cArmRequired: false,
      };

      mockPrismaService.theatreRequest.create.mockResolvedValue(createdRequest);

      await service.create({
        procedureName: 'Knee Scope',
        theatreRoom: 'OR-2',
        scheduledDatetime: new Date().toISOString(),
        cArmRequired: false,
      });

      expect(mockPrismaService.cArmRequest.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should validate status transitions correctly', async () => {
      const mockRequest = {
        id: 'req-1',
        status: 'Scheduled',
        cArmRequired: false,
      };

      mockPrismaService.theatreRequest.findUnique.mockResolvedValue(
        mockRequest,
      );
      mockPrismaService.theatreRequest.update.mockResolvedValue({
        ...mockRequest,
        status: 'Assigned',
      });

      // Valid: Scheduled -> Assigned
      const result = await service.update('req-1', { status: 'Assigned' });
      expect(result.status).toBe('Assigned');

      // Invalid: Scheduled -> In Progress directly
      mockPrismaService.theatreRequest.findUnique.mockResolvedValue(
        mockRequest,
      );
      await expect(
        service.update('req-1', { status: 'In Progress' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('cancelCase', () => {
    it('should cascade cancel state to linked C-Arm requests and assignments', async () => {
      const mockRequest = {
        id: 'req-1',
        status: 'Assigned',
        assignment: {
          id: 'assign-1',
          assignedStaffId: 'staff-1',
        },
      };

      mockPrismaService.theatreRequest.findUnique.mockResolvedValue(
        mockRequest,
      );
      mockPrismaService.theatreRequest.update.mockResolvedValue({
        ...mockRequest,
        status: 'Cancelled',
      });

      const result = await service.cancelCase('req-1', 'admin-uuid');
      expect(result.status).toBe('Cancelled');
      expect(mockPrismaService.cArmRequest.updateMany).toHaveBeenCalledWith({
        where: { theatreRequestId: 'req-1' },
        data: { status: 'Cancelled', equipmentStatus: 'Cancelled' },
      });
      expect(mockPrismaService.assignment.update).toHaveBeenCalledWith({
        where: { id: 'assign-1' },
        data: { status: 'Cancelled' },
      });
      expect(mockPrismaService.staff.update).toHaveBeenCalledWith({
        where: { id: 'staff-1' },
        data: { availability: 'Available' },
      });
    });
  });

  describe('createCArmRequest Advanced Qualification Gate', () => {
    it('should fail to create a C-Arm request if qualificationLock is true and the assigned staff lacks the C-ARM qualification badge', async () => {
      const mockRequest = {
        id: 'req-1',
        location: 'OR-3',
        scheduledTime: new Date(),
        assignment: {
          assignedStaffId: 'staff-1',
          staff: {
            firstName: 'John',
            lastName: 'Doe',
            staffQualifications: [
              {
                qualification: {
                  name: 'X-RAY',
                  code: 'XR',
                },
              },
            ],
          },
        },
      };

      mockPrismaService.theatreRequest.findUnique.mockResolvedValue(
        mockRequest,
      );

      await expect(
        service.createCArmRequest('req-1', { qualificationLock: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should successfully create C-Arm request if the assigned staff possesses the C-ARM qualification badge', async () => {
      const mockRequest = {
        id: 'req-1',
        location: 'OR-3',
        scheduledTime: new Date(),
        assignment: {
          assignedStaffId: 'staff-1',
          staff: {
            firstName: 'Jane',
            lastName: 'Doe',
            staffQualifications: [
              {
                qualification: {
                  name: 'C-ARM',
                  code: 'C-ARM',
                },
              },
            ],
          },
        },
      };

      mockPrismaService.theatreRequest.findUnique.mockResolvedValue(
        mockRequest,
      );
      mockPrismaService.cArmRequest.create.mockResolvedValue({
        id: 'carm-req-1',
      });

      const result = await service.createCArmRequest('req-1', {
        qualificationLock: true,
      });
      expect(result).toBeDefined();
      expect(mockPrismaService.cArmRequest.create).toHaveBeenCalled();
    });
  });
});
