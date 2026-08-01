import { Test, TestingModule } from '@nestjs/testing';
import { FcmService } from './fcm.service';
import { PrismaService } from '../prisma/prisma.service';
import { FcmNotificationBroker } from './fcm-notification.broker';
import { NotificationService } from './notification.service';

describe('FcmService - Push Retry Loop & Health Logging', () => {
  let service: FcmService;
  let broker: FcmNotificationBroker;
  let prisma: PrismaService;
  let notificationService: NotificationService;

  const mockPrismaService = {
    systemConfig: {
      findFirst: jest.fn(),
    },
    notification: {
      update: jest.fn(),
    },
    systemHealthLog: {
      create: jest.fn(),
    },
  };

  const mockBroker = {
    send: jest.fn(),
  };

  const mockNotificationService = {
    updateStatus: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FcmService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: FcmNotificationBroker, useValue: mockBroker },
        { provide: NotificationService, useValue: mockNotificationService },
      ],
    }).compile();

    service = module.get<FcmService>(FcmService);
    broker = module.get<FcmNotificationBroker>(FcmNotificationBroker);
    prisma = module.get<PrismaService>(PrismaService);
    notificationService = module.get<NotificationService>(NotificationService);
  });

  it('should succeed on first try', async () => {
    mockPrismaService.systemConfig.findFirst.mockResolvedValue({
      configValue: '3',
    });
    mockBroker.send.mockResolvedValue('msg-id-1');

    const result = await service.sendNotification(
      'notif-1',
      'token-1',
      'title',
      'body',
    );

    expect(result).toBe('msg-id-1');
    expect(broker.send).toHaveBeenCalledTimes(1);
    expect(notificationService.updateStatus).toHaveBeenCalledWith(
      'notif-1',
      'Sent',
    );
  });

  it('should retry and succeed on third try', async () => {
    mockPrismaService.systemConfig.findFirst.mockResolvedValue({
      configValue: '3',
    });
    mockBroker.send
      .mockRejectedValueOnce(new Error('Transient connection drop 1'))
      .mockRejectedValueOnce(new Error('Transient connection drop 2'))
      .mockResolvedValueOnce('msg-id-3');

    const result = await service.sendNotification(
      'notif-1',
      'token-1',
      'title',
      'body',
    );

    expect(result).toBe('msg-id-3');
    expect(broker.send).toHaveBeenCalledTimes(3);
    expect(notificationService.updateStatus).toHaveBeenCalledWith(
      'notif-1',
      'Sent',
    );
  });

  it('should fail after maximum retries and log to SystemHealthLog', async () => {
    mockPrismaService.systemConfig.findFirst.mockResolvedValue({
      configValue: '3',
    });
    const finalError = new Error('Persistent FCM crash');
    mockBroker.send.mockRejectedValue(finalError);

    await expect(
      service.sendNotification('notif-1', 'token-1', 'title', 'body'),
    ).rejects.toThrow(finalError);

    expect(broker.send).toHaveBeenCalledTimes(3);
    expect(notificationService.updateStatus).toHaveBeenCalledWith(
      'notif-1',
      'Failed',
    );
    expect(mockPrismaService.systemHealthLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        serviceName: 'FcmService',
        status: 'Unhealthy',
        details: expect.objectContaining({
          notificationId: 'notif-1',
          error: 'Persistent FCM crash',
          attempts: 3,
        }),
      }),
    });
  });
});
