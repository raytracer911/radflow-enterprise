import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { PrismaService } from '../prisma/prisma.service';
import { AppGateway } from '../websocket/app.gateway';

describe('HealthController', () => {
  let controller: HealthController;
  let prisma: PrismaService;

  const mockPrismaService = {
    $queryRaw: jest.fn(),
    user: { count: jest.fn().mockResolvedValue(10) },
    staff: { count: jest.fn().mockResolvedValue(5) },
    assignment: { count: jest.fn().mockResolvedValue(100) },
    emergencyRequest: { count: jest.fn().mockResolvedValue(2) },
    theatreRequest: { count: jest.fn().mockResolvedValue(3) },
    notification: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  const mockAppGateway = {
    server: {
      emit: jest.fn(),
    },
  };

  const mockNotificationQueue = {
    getJobCounts: jest.fn().mockResolvedValue({ waiting: 2, active: 1 }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: AppGateway,
          useValue: mockAppGateway,
        },
        {
          provide: 'BullQueue_notification-queue',
          useValue: mockNotificationQueue,
        },
        {
          provide: 'REDIS_CLIENT',
          useValue: { ping: jest.fn().mockResolvedValue('PONG') },
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getHealth', () => {
    it('should return simple healthy status if database ping succeeds', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([1]);
      const result = await controller.getHealth();
      expect(result.status).toBe('healthy');
      expect(result.database).toBe('healthy');
      expect(result.redis).toBe('healthy');
      expect(result.storage).toBe('healthy');
    });

    it('should throw InternalServerErrorException if database ping fails', async () => {
      mockPrismaService.$queryRaw.mockRejectedValue(new Error('DB Down'));
      await expect(controller.getHealth()).rejects.toThrow();
    });
  });

  describe('getDetailedHealth', () => {
    it('should return detailed healthy status and SLA telemetry', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([1]);
      const result = await controller.getDetailedHealth();
      expect(result.database).toBe('healthy');
      expect(result.redis).toBe('healthy');
      expect(result.notificationInfrastructure).toBeDefined();
      expect(result.notificationInfrastructure.slas.standard).toBeDefined();
    });

    it('should throw InternalServerErrorException if database ping fails in detailed check', async () => {
      mockPrismaService.$queryRaw.mockRejectedValue(new Error('DB Down'));
      await expect(controller.getDetailedHealth()).rejects.toThrow();
    });
  });

  describe('getMetrics', () => {
    it('should return node and thresholds metrics', async () => {
      const result = await controller.getMetrics();
      expect(result.system).toBeDefined();
      expect(result.thresholds.totalUsers).toBe(10);
    });
  });
});

