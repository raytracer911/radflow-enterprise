import { Test, TestingModule } from '@nestjs/testing';
import { EmergencyService } from './emergency.service';
import { PrismaService } from '../prisma/prisma.service';
import { RouterService } from '../router/router.service';
import { IntegrationService } from '../integration/integration.service';
import { AuditService } from '../audit/audit.service';
import { AppGateway } from '../websocket/app.gateway';
import { NotificationService } from '../notification/notification.service';
import { BadRequestException } from '@nestjs/common';
import { EmergencyPriority } from '@prisma/client';

describe('EmergencyService', () => {
  let service: EmergencyService;
  let prisma: PrismaService;
  let routerService: RouterService;

  const mockPrismaService: any = {
    $transaction: jest.fn((callback: any) => callback(mockPrismaService)),
    emergencyRequest: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    user: {
      findFirst: jest.fn(),
    },
    modality: {
      findUnique: jest.fn(),
    },
    staff: {
      findUnique: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
    },
    assignment: {
      update: jest.fn(),
      findUnique: jest.fn(),
    },
    assignmentHistory: {
      create: jest.fn(),
    },
  };

  const mockRouterService = {
    assignRequest: jest.fn(),
    reassign: jest.fn(),
  };

  const mockIntegrationService = {
    syncWithRIS: jest.fn(),
    dispatchHL7Event: jest.fn(),
  };

  const mockAuditService = {
    logEvent: jest.fn(),
  };

  const mockAppGateway = {
    broadcast: jest.fn(),
  };

  const mockNotificationService = {
    queueAlert: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmergencyService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: RouterService, useValue: mockRouterService },
        { provide: IntegrationService, useValue: mockIntegrationService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: AppGateway, useValue: mockAppGateway },
        { provide: NotificationService, useValue: mockNotificationService },
      ],
    }).compile();

    service = module.get<EmergencyService>(EmergencyService);
    prisma = module.get<PrismaService>(PrismaService);
    routerService = module.get<RouterService>(RouterService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create a request and trigger auto-routing if Critical', async () => {
      mockPrismaService.user.findFirst.mockResolvedValue({ id: 'admin-1' });
      mockPrismaService.modality.findUnique.mockResolvedValue({ id: 'mod-1' });
      mockPrismaService.emergencyRequest.create.mockResolvedValue({
        id: 'req-1',
        patientIdentifier: 'PAT-1',
        priority: 'Critical',
        status: 'Created',
      });

      const result = await service.create({
        patientIdentifier: 'PAT-1',
        location: 'ER-Bay-1',
        requestType: 'Trauma Evaluation',
        priority: 'Critical',
        requestedModality: 'CT',
        notes: 'Severe trauma',
        requestingUserId: 'user-1',
      });

      expect(mockPrismaService.emergencyRequest.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            patientId: 'PAT-1',
            location: 'ER-Bay-1',
            requestType: 'Trauma Evaluation',
            priority: EmergencyPriority.Critical,
            status: 'Created',
          }),
        }),
      );
      expect(mockRouterService.assignRequest).toHaveBeenCalledWith(
        'req-1',
        'emergency',
        'user-1',
      );
    });
  });

  describe('state machine transitions', () => {
    it('should enforce state machine and block invalid transitions', async () => {
      mockPrismaService.emergencyRequest.findUnique.mockResolvedValue({
        id: 'req-1',
        status: 'Created',
      });

      // Valid: Created -> Assigned (Sent)
      mockPrismaService.emergencyRequest.update.mockResolvedValue({
        status: 'Accepted',
      });
      await expect(service.acknowledge('req-1')).rejects.toThrow(
        BadRequestException,
      ); // Created directly to Accepted is invalid

      // Let's mock req as Assigned
      mockPrismaService.emergencyRequest.findUnique.mockResolvedValue({
        id: 'req-1',
        status: 'Assigned',
        assignment: { id: 'assign-1', assignedStaffId: 'staff-1' },
      });
      mockPrismaService.staff.findUnique.mockResolvedValue({
        userId: 'user-1',
      });

      const ackResult = await service.acknowledge('req-1');
      expect(ackResult).toBeDefined();
    });

    it('should only allow closing a request if it is Completed', async () => {
      mockPrismaService.emergencyRequest.findUnique.mockResolvedValue({
        id: 'req-1',
        status: 'Created',
      });

      await expect(service.close('req-1', 'user-1')).rejects.toThrow(
        BadRequestException,
      );

      mockPrismaService.emergencyRequest.findUnique.mockResolvedValue({
        id: 'req-1',
        status: 'Completed',
      });
      mockPrismaService.emergencyRequest.update.mockResolvedValue({
        status: 'Closed',
      });

      const result = await service.close('req-1', 'user-1');
      expect(result.status).toBe('Closed');
    });
  });
});
