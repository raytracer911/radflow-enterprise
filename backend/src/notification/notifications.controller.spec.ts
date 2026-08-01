import { Test, TestingModule } from '@nestjs/testing';
import { NotificationsController } from './notifications.controller';
import { NotificationService } from './notification.service';

describe('NotificationsController', () => {
  let controller: NotificationsController;
  let service: NotificationService;

  const mockNotificationService = {
    findAllForUser: jest.fn(),
    findOne: jest.fn(),
    markAsRead: jest.fn(),
    registerDevice: jest.fn(),
    sendMockAlert: jest.fn(),
    updateStatus: jest.fn(),
    acknowledgeNotification: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [NotificationsController],
      providers: [
        {
          provide: NotificationService,
          useValue: mockNotificationService,
        },
      ],
    }).compile();

    controller = module.get<NotificationsController>(NotificationsController);
    service = module.get<NotificationService>(NotificationService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should invoke findAllForUser service', async () => {
      const mockReq = { user: { sub: 'user-uuid' } };
      mockNotificationService.findAllForUser.mockResolvedValue({
        notifications: [],
      });

      const result = await controller.findAll(mockReq, { page: 1, limit: 20 });
      expect(result).toEqual({ notifications: [] });
      expect(service.findAllForUser).toHaveBeenCalledWith(
        'user-uuid',
        1,
        20,
        undefined,
      );
    });
  });

  describe('findOne', () => {
    it('should invoke findOne service', async () => {
      const mockReq = { user: { sub: 'user-uuid' } };
      mockNotificationService.findOne.mockResolvedValue({
        id: 'notif-uuid',
        title: 'Alert',
      });

      const result = await controller.findOne(mockReq, 'notif-uuid');
      expect(result).toEqual({ id: 'notif-uuid', title: 'Alert' });
      expect(service.findOne).toHaveBeenCalledWith('notif-uuid', 'user-uuid');
    });
  });

  describe('read', () => {
    it('should invoke updateStatus service', async () => {
      const mockReq = { user: { sub: 'user-uuid' } };
      mockNotificationService.updateStatus.mockResolvedValue({
        id: 'notif-uuid',
        status: 'Viewed',
      });

      const result = await controller.read(mockReq, 'notif-uuid');
      expect(result).toEqual({ id: 'notif-uuid', status: 'Viewed' });
      expect(service.updateStatus).toHaveBeenCalledWith(
        'notif-uuid',
        'Viewed',
        'user-uuid',
      );
    });
  });

  describe('acknowledge', () => {
    it('should invoke acknowledgeNotification service', async () => {
      const mockReq = { user: { sub: 'user-uuid' } };
      const dto = { action: 'Accept', reason: 'I am ready' };
      mockNotificationService.acknowledgeNotification.mockResolvedValue({
        success: true,
        releaseAudio: true,
      });

      const result = await controller.acknowledge(mockReq, 'notif-uuid', dto);
      expect(result).toEqual({ success: true, releaseAudio: true });
      expect(service.acknowledgeNotification).toHaveBeenCalledWith(
        'notif-uuid',
        'user-uuid',
        'Accept',
        'I am ready',
      );
    });
  });

  describe('registerDevice', () => {
    it('should invoke registerDevice service with new parameters', async () => {
      const mockReq = { user: { sub: 'user-uuid' } };
      const dto = {
        device_id: 'device-123',
        fcm_token: 'token-abc',
        browser_type: 'Chrome',
        operating_system: 'Windows',
      };
      mockNotificationService.registerDevice.mockResolvedValue({
        id: 'device-uuid',
      });

      const result = await controller.registerDevice(mockReq, dto);
      expect(result).toEqual({ id: 'device-uuid' });
      expect(service.registerDevice).toHaveBeenCalledWith('user-uuid', {
        deviceId: 'device-123',
        fcmToken: 'token-abc',
        browserType: 'Chrome',
        operatingSystem: 'Windows',
        platform: 'Windows',
        deviceName: 'Chrome',
      });
    });

    it('should invoke registerDevice service with legacy parameters for backward compatibility', async () => {
      const mockReq = { user: { sub: 'user-uuid' } };
      const dto = {
        fcmToken: 'token-abc',
        platform: 'Web',
        deviceName: 'Chrome',
      };
      mockNotificationService.registerDevice.mockResolvedValue({
        id: 'device-uuid',
      });

      const result = await controller.registerDevice(mockReq, dto);
      expect(result).toEqual({ id: 'device-uuid' });
      expect(service.registerDevice).toHaveBeenCalledWith('user-uuid', {
        deviceId: 'Chrome',
        fcmToken: 'token-abc',
        browserType: 'Chrome',
        operatingSystem: 'Web',
        platform: 'Web',
        deviceName: 'Chrome',
      });
    });
  });

  describe('test', () => {
    it('should invoke sendMockAlert service', async () => {
      const mockReq = { user: { sub: 'admin-uuid' } };
      mockNotificationService.sendMockAlert.mockResolvedValue({
        id: 'notif-uuid',
      });

      const result = await controller.test(mockReq);
      expect(result).toEqual({ id: 'notif-uuid' });
      expect(service.sendMockAlert).toHaveBeenCalledWith('admin-uuid');
    });
  });
});
