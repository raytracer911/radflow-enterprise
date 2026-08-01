import { Test, TestingModule } from '@nestjs/testing';
import { NotificationProcessor } from './notification.processor';
import { FcmService } from './fcm.service';
import { Job } from 'bullmq';

describe('NotificationProcessor', () => {
  let processor: NotificationProcessor;
  let fcmService: FcmService;

  const mockFcmService = {
    sendNotification: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationProcessor,
        { provide: FcmService, useValue: mockFcmService },
      ],
    }).compile();

    processor = module.get<NotificationProcessor>(NotificationProcessor);
    fcmService = module.get<FcmService>(FcmService);
  });

  it('should be defined', () => {
    expect(processor).toBeDefined();
  });

  describe('process', () => {
    it('should process job successfully and call sendNotification', async () => {
      const mockJob = {
        id: 'job-123',
        name: 'send-notif',
        data: {
          notificationId: 'notif-1',
          token: 'token-123',
          title: 'Hello',
          body: 'World',
          dataPayload: { key: 'value' },
        },
      } as unknown as Job;

      mockFcmService.sendNotification.mockResolvedValue({ messageId: 'msg-1' });

      await processor.process(mockJob);

      expect(fcmService.sendNotification).toHaveBeenCalledWith(
        'notif-1',
        'token-123',
        'Hello',
        'World',
        { key: 'value' },
      );
    });

    it('should log error and rethrow if sendNotification fails', async () => {
      const mockJob = {
        id: 'job-123',
        name: 'send-notif',
        data: {
          notificationId: 'notif-1',
          token: 'token-123',
          title: 'Hello',
          body: 'World',
          dataPayload: null,
        },
      } as unknown as Job;

      const mockError = new Error('FCM disconnect');
      mockFcmService.sendNotification.mockRejectedValue(mockError);

      await expect(processor.process(mockJob)).rejects.toThrow(
        'FCM disconnect',
      );
    });
  });
});
