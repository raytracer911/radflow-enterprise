import { Test, TestingModule } from '@nestjs/testing';
import { Hl7IntegrationService } from './hl7-integration.service';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '../config/config.service';
import { RouterService } from '../router/router.service';
import { AppGateway } from '../websocket/app.gateway';
import { BadRequestException } from '@nestjs/common';

describe('Hl7IntegrationService', () => {
  let service: Hl7IntegrationService;
  let mockPrisma: any;
  let mockConfig: any;
  let mockRouter: any;
  let mockGateway: any;

  beforeEach(async () => {
    mockPrisma = {
      role: {
        findFirst: jest.fn().mockResolvedValue({ id: 'admin-role-id' }),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: 'admin-user-id' }),
      },
      modality: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'modality-id', name: 'CT' }),
        create: jest.fn().mockResolvedValue({ id: 'modality-id', name: 'CT' }),
      },
      emergencyRequest: {
        create: jest.fn().mockResolvedValue({ id: 'er-req-id' }),
        count: jest.fn().mockResolvedValue(2),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      theatreRequest: {
        create: jest.fn().mockResolvedValue({ id: 'theatre-req-id' }),
        count: jest.fn().mockResolvedValue(1),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      integrationErrorQueue: {
        count: jest.fn().mockResolvedValue(1),
        aggregate: jest.fn().mockResolvedValue({ _sum: { retryAttempts: 3 } }),
        create: jest.fn().mockResolvedValue({ id: 'err-id' }),
        update: jest.fn().mockResolvedValue({ id: 'err-id' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'err-id',
          rawMessage:
            'MSH|^~\\&|SEND|FAC|||2026||ORM^O01|MSG1|P|2.3\rPID|1||PAT12345||DOE^JOHN\rPV1|1|O|ER\rORC|NW|ORD5678\rOBR|1|ORD5678||CT_HEAD',
        }),
      },
    };

    mockConfig = {
      getBoolean: jest.fn().mockResolvedValue(true),
    };

    mockRouter = {
      assignRequest: jest
        .fn()
        .mockResolvedValue({ success: true, technologistId: 'tech-id' }),
    };

    mockGateway = {
      broadcast: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        Hl7IntegrationService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
        { provide: RouterService, useValue: mockRouter },
        { provide: AppGateway, useValue: mockGateway },
      ],
    }).compile();

    service = module.get<Hl7IntegrationService>(Hl7IntegrationService);
    await service.onModuleInit();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should throw BadRequestException if integrations are disabled', async () => {
    mockConfig.getBoolean.mockImplementation((key: string) => {
      if (key === 'hl7_enabled') return Promise.resolve(false);
      return Promise.resolve(true);
    });

    const rawMessage = `MSH|^~\\&|SEND|FAC|||2026||ORM^O01|MSG1|P|2.3`;
    await expect(service.processRawMessage(rawMessage)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('should throw BadRequestException on missing segments and log to queue', async () => {
    const invalidMessage = `MSH|^~\\&|SEND|FAC|||2026||ORM^O01|MSG1|P|2.3`; // missing PID/ORC/OBR
    await expect(service.processRawMessage(invalidMessage)).rejects.toThrow(
      BadRequestException,
    );
    expect(mockPrisma.integrationErrorQueue.create).toHaveBeenCalled();
  });

  it('should throw BadRequestException if duplicate Order ID check triggers', async () => {
    mockPrisma.emergencyRequest.findFirst.mockResolvedValue({
      id: 'existing-id',
    });
    const rawMessage = [
      'MSH|^~\\&|RADFLOW|RIS|HL7_ENGINE|BROKER|20260612200000||ORM^O01|MSG0002|P|2.3',
      'PID|1||PAT12345||DOE^JOHN',
      'PV1|1|O|ER^Room 1',
      'ORC|NW|ORD5678',
      'OBR|1|ORD5678||CT_HEAD^CT Head',
    ].join('\r');

    await expect(service.processRawMessage(rawMessage)).rejects.toThrow(
      /Duplicate message detected/,
    );
    expect(mockPrisma.integrationErrorQueue.create).toHaveBeenCalled();
  });

  it('should parse a standard HL7 ORM emergency message and trigger assignRequest', async () => {
    const rawMessage = [
      'MSH|^~\\&|RADFLOW|RIS|HL7_ENGINE|BROKER|20260612200000||ORM^O01|MSG0002|P|2.3',
      'PID|1||PAT12345||DOE^JOHN||19800101|M',
      'PV1|1|O|ER^Room 1',
      'ORC|NW|ORD5678|||||STAT||20260612200000',
      'OBR|1|ORD5678||CT_HEAD^CT Head|||20260612200000',
    ].join('\r');

    const result = await service.processRawMessage(rawMessage);

    expect(result.success).toBe(true);
    expect(result.data.externalOrderId).toBe('ORD5678');
    expect(result.data.patientIdentifier).toBe('PAT12345');
    expect(result.data.procedureName).toBe('CT Head');
    expect(result.data.priorityLevel).toBe('CRITICAL');
    expect(result.data.locationSignature).toBe('ER');
    expect(result.data.createdType).toBe('emergency');

    expect(mockPrisma.emergencyRequest.create).toHaveBeenCalled();
    expect(mockRouter.assignRequest).toHaveBeenCalledWith(
      'er-req-id',
      'emergency',
    );
    expect(mockGateway.broadcast).toHaveBeenCalledWith(
      'assignment_updated',
      expect.any(Object),
    );
  });

  it('should compile telemetry counts correctly', async () => {
    const telemetry = service.getTelemetry();
    expect(telemetry.failedMessages).toBe(1);
    expect(telemetry.retryAttempts).toBe(3);
    expect(telemetry.messagesProcessed).toBe(3); // 2 emergency + 1 theatre
    expect(telemetry.messagesReceived).toBe(4); // 3 processed + 1 total failed
  });

  it('should support retryFailedMessage and transition status on success', async () => {
    const result = await service.retryFailedMessage('err-id');
    expect(result.success).toBe(true);
    expect(mockPrisma.integrationErrorQueue.update).toHaveBeenLastCalledWith({
      where: { id: 'err-id' },
      data: {
        status: 'Resolved',
        rawMessage: expect.any(String),
      },
    });
  });
});
