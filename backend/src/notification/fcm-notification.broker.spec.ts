import { Test, TestingModule } from '@nestjs/testing';
import { FcmNotificationBroker } from './fcm-notification.broker';
import { FcmService } from './fcm.service';
import { NotificationPayloadDto } from './dto/notification-payload.dto';

// Mock Firebase Admin messaging and app
jest.mock('firebase-admin/messaging', () => ({
  getMessaging: () => ({
    send: jest.fn().mockResolvedValue('mock_messaging_send_id'),
  }),
}));

jest.mock('firebase-admin/app', () => ({
  getApps: () => [{ name: '[DEFAULT]' }],
}));

describe('FcmNotificationBroker', () => {
  let broker: FcmNotificationBroker;

  const mockFcmService = {};

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FcmNotificationBroker,
        { provide: FcmService, useValue: mockFcmService },
      ],
    }).compile();

    broker = module.get<FcmNotificationBroker>(FcmNotificationBroker);
    jest.clearAllMocks();
  });

  it('should print payload and return mock message ID when Firebase configuration is not loaded', async () => {
    // Ensure config loaded variables are not set
    delete process.env.FIREBASE_CONFIG_LOADED;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    delete process.env.FIREBASE_PRIVATE_KEY;

    const payload: NotificationPayloadDto = {
      title: 'Emergency Case',
      body: 'High priority trauma',
      priority: 'CRITICAL',
      type: 'EMERGENCY',
      entityId: 'a0280eb4-2e4a-4c28-971c-308e9a622359',
    };

    const loggerSpy = jest.spyOn((broker as any).logger, 'log');

    const result = await broker.send('mock_fcm_token', payload);

    expect(result).toContain('mock_msg_id_');
    expect(loggerSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        '[DEVELOPMENT MOCK FALLBACK] FCM configuration not loaded',
      ),
    );
  });

  it('should call getMessaging().send when Firebase configuration is loaded', async () => {
    process.env.FIREBASE_CONFIG_LOADED = 'true';

    const payload: NotificationPayloadDto = {
      title: 'Emergency Case',
      body: 'High priority trauma',
      priority: 'CRITICAL',
      type: 'EMERGENCY',
      entityId: 'a0280eb4-2e4a-4c28-971c-308e9a622359',
    };

    const result = await broker.send('real_fcm_token', payload);

    expect(result).toBe('mock_messaging_send_id');

    // Clean up env variable
    delete process.env.FIREBASE_CONFIG_LOADED;
  });
});
