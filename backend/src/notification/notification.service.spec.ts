import { Test, TestingModule } from '@nestjs/testing';
import { NotificationService } from './notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { AppGateway } from '../websocket/app.gateway';
import { AssignmentsService } from '../users/assignments.service';
import { getQueueToken } from '@nestjs/bullmq';
import {
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { NotificationEscalationWorker } from './notification-escalation.worker';
import { RouterService } from '../router/router.service';
import { AuditService } from '../audit/audit.service';

describe('NotificationService', () => {
  let service: NotificationService;
  let prisma: PrismaService;
  let gateway: AppGateway;
  let assignmentsService: AssignmentsService;
  let queue: any;
  let module: TestingModule;

  const mockQueue = {
    add: jest.fn(),
  };

  const mockPrismaService = {
    $transaction: jest.fn().mockImplementation((cb) => cb(mockPrismaService)),
    user: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    staff: {
      findFirst: jest.fn(),
    },
    assignment: {
      findFirst: jest.fn(),
    },
    notification: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    systemConfig: {
      findFirst: jest.fn(),
    },
    escalationTracking: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    notificationEscalation: {
      create: jest.fn(),
    },
    systemHealthLog: {
      create: jest.fn(),
    },
    notificationDevice: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockAppGateway = {
    broadcast: jest.fn(),
  };

  const mockAssignmentsService = {
    accept: jest.fn(),
    reject: jest.fn(),
  };

  const mockRouterService = {
    reassign: jest.fn(),
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({}),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    module = await Test.createTestingModule({
      providers: [
        NotificationService,
        NotificationEscalationWorker,
        {
          provide: getQueueToken('notification-queue'),
          useValue: mockQueue,
        },
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: AppGateway,
          useValue: mockAppGateway,
        },
        {
          provide: AssignmentsService,
          useValue: mockAssignmentsService,
        },
        {
          provide: RouterService,
          useValue: mockRouterService,
        },
        {
          provide: AuditService,
          useValue: mockAuditService,
        },
      ],
    }).compile();

    service = module.get<NotificationService>(NotificationService);
    prisma = module.get<PrismaService>(PrismaService);
    gateway = module.get<AppGateway>(AppGateway);
    assignmentsService = module.get<AssignmentsService>(AssignmentsService);
    queue = module.get(getQueueToken('notification-queue'));
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('queueAlert', () => {
    it('should fail if user is not found', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      const result = await service.queueAlert(
        'TEST',
        'user-1',
        'Title',
        'Body',
      );
      expect(result).toBeUndefined();
    });

    it('should transition to Sent if user has no FCM token', async () => {
      const mockUser = { id: 'user-1', fcmToken: null };
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.notification.create.mockResolvedValue({
        id: 'notif-1',
        status: 'Created',
      });
      mockPrismaService.notification.findUnique.mockResolvedValue({
        id: 'notif-1',
        status: 'Sent',
      });

      // Mock updateStatus behavior
      jest
        .spyOn(service, 'updateStatus')
        .mockResolvedValue({ id: 'notif-1', status: 'Sent' } as any);

      const result = await service.queueAlert(
        'TEST',
        'user-1',
        'Title',
        'Body',
      );
      expect(result.status).toBe('Sent');
      expect(service.updateStatus).toHaveBeenCalledWith('notif-1', 'Sent');
    });

    it('should queue and transition to Queued if FCM token exists', async () => {
      const mockUser = { id: 'user-1', fcmToken: 'fcm-token-123' };
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.notification.create.mockResolvedValue({
        id: 'notif-1',
        status: 'Created',
      });
      mockPrismaService.notification.findUnique.mockResolvedValue({
        id: 'notif-1',
        status: 'Queued',
      });

      jest
        .spyOn(service, 'updateStatus')
        .mockResolvedValue({ id: 'notif-1', status: 'Queued' } as any);

      const result = await service.queueAlert(
        'TEST',
        'user-1',
        'Title',
        'Body',
        { entityId: 'entity-1' },
      );
      expect(result.status).toBe('Queued');
      expect(queue.add).toHaveBeenCalled();
      expect(service.updateStatus).toHaveBeenCalledWith('notif-1', 'Queued');
    });
  });

  describe('validateStatusTransition', () => {
    it('should allow valid transitions', () => {
      // Created -> Queued
      expect(() =>
        service.validateStatusTransition('Created', 'Queued'),
      ).not.toThrow();
      // Queued -> Sent
      expect(() =>
        service.validateStatusTransition('Queued', 'Sent'),
      ).not.toThrow();
      // Sent -> Delivered
      expect(() =>
        service.validateStatusTransition('Sent', 'Delivered'),
      ).not.toThrow();
      // Delivered -> Viewed
      expect(() =>
        service.validateStatusTransition('Delivered', 'Viewed'),
      ).not.toThrow();
      // Viewed -> Acknowledged
      expect(() =>
        service.validateStatusTransition('Viewed', 'Acknowledged'),
      ).not.toThrow();
    });

    it('should throw BadRequestException on invalid transitions', () => {
      // Acknowledged -> Sent (cannot transition from terminal state)
      expect(() =>
        service.validateStatusTransition('Acknowledged', 'Sent'),
      ).toThrow(BadRequestException);
      // Acknowledged -> Created (cannot transition backwards from terminal state)
      expect(() =>
        service.validateStatusTransition('Acknowledged', 'Created'),
      ).toThrow(BadRequestException);
    });
  });

  describe('updateStatus', () => {
    it('should throw NotFoundException if notification does not exist', async () => {
      mockPrismaService.notification.findUnique.mockResolvedValue(null);
      await expect(service.updateStatus('notif-1', 'Sent')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException if user mismatch occurs', async () => {
      mockPrismaService.notification.findUnique.mockResolvedValue({
        id: 'notif-1',
        userId: 'user-1',
        status: 'Created',
      });
      await expect(
        service.updateStatus('notif-1', 'Sent', 'user-2'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should update status and record sentTime on Sent transition', async () => {
      mockPrismaService.notification.findUnique.mockResolvedValue({
        id: 'notif-1',
        userId: 'user-1',
        status: 'Created',
      });
      mockPrismaService.notification.update.mockImplementation(({ data }) => ({
        id: 'notif-1',
        status: data.status,
        sentTime: data.sentTime,
      }));

      const result = await service.updateStatus('notif-1', 'Sent');
      expect(result.status).toBe('Sent');
      expect(result.sentTime).toBeInstanceOf(Date);
      expect(gateway.broadcast).toHaveBeenCalledWith(
        'Notification Updated',
        expect.any(Object),
      );
    });
  });

  describe('getFeedForUser', () => {
    it('should return segregated feeds', async () => {
      const mockNotifications = [
        { id: '1', status: 'Created', sentAt: new Date() },
        { id: '2', status: 'Viewed', sentAt: new Date() },
        { id: '3', status: 'Escalated', sentAt: new Date() },
      ];
      mockPrismaService.notification.findMany.mockResolvedValue(
        mockNotifications,
      );

      const feed = await service.getFeedForUser('user-1');
      expect(feed.unread).toHaveLength(1);
      expect(feed.unread[0].id).toBe('1');
      expect(feed.read).toHaveLength(1);
      expect(feed.read[0].id).toBe('2');
      expect(feed.escalated).toHaveLength(1);
      expect(feed.escalated[0].id).toBe('3');
    });
  });

  describe('acknowledgeNotification', () => {
    it('should acknowledge notification and invoke accept on linked assignment', async () => {
      const mockNotif = {
        id: 'notif-1',
        userId: 'user-1',
        status: 'Viewed',
        payload: JSON.stringify({ data: { assignmentId: 'assign-123' } }),
      };
      mockPrismaService.notification.findUnique.mockResolvedValue(mockNotif);
      jest
        .spyOn(service, 'updateStatus')
        .mockResolvedValue({ ...mockNotif, status: 'Acknowledged' } as any);
      mockPrismaService.user.findUnique.mockResolvedValue({ id: 'user-1' });

      const result = await service.acknowledgeNotification(
        'notif-1',
        'user-1',
        'Accept',
      );

      expect(result.success).toBe(true);
      expect(assignmentsService.accept).toHaveBeenCalledWith(
        'user-1',
        'assign-123',
      );
    });

    it('should acknowledge notification and invoke reject on linked assignment', async () => {
      const mockNotif = {
        id: 'notif-1',
        userId: 'user-1',
        status: 'Viewed',
        payload: JSON.stringify({ data: { assignmentId: 'assign-123' } }),
      };
      mockPrismaService.notification.findUnique.mockResolvedValue(mockNotif);
      jest
        .spyOn(service, 'updateStatus')
        .mockResolvedValue({ ...mockNotif, status: 'Acknowledged' } as any);
      mockPrismaService.user.findUnique.mockResolvedValue({ id: 'user-1' });

      const result = await service.acknowledgeNotification(
        'notif-1',
        'user-1',
        'Reject',
        'Busy with another task',
      );

      expect(result.success).toBe(true);
      expect(assignmentsService.reject).toHaveBeenCalledWith(
        'user-1',
        'assign-123',
        'Busy with another task',
      );
    });

    it('should throw BadRequestException on invalid action', async () => {
      const mockNotif = {
        id: 'notif-1',
        userId: 'user-1',
        status: 'Viewed',
        payload: JSON.stringify({ data: { assignmentId: 'assign-123' } }),
      };
      mockPrismaService.notification.findUnique.mockResolvedValue(mockNotif);
      jest
        .spyOn(service, 'updateStatus')
        .mockResolvedValue({ ...mockNotif, status: 'Acknowledged' } as any);
      mockPrismaService.user.findUnique.mockResolvedValue({ id: 'user-1' });

      await expect(
        service.acknowledgeNotification('notif-1', 'user-1', 'INVALID'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('NotificationEscalationWorker - Three-Tier SLA Escalations', () => {
    let worker: NotificationEscalationWorker;
    let routerService: RouterService;

    beforeEach(() => {
      worker = module.get<NotificationEscalationWorker>(
        NotificationEscalationWorker,
      );
      routerService = module.get<RouterService>(RouterService);
    });

    it('should sweep active notifications and trigger Level 1 User Reminder (>= 5m)', async () => {
      const sentAt = new Date(Date.now() - 6 * 60 * 1000); // 6 minutes ago
      mockPrismaService.systemConfig.findFirst.mockImplementation(
        async (args) => {
          if (args.where.configKey === 'REMINDER_INTERVAL_1')
            return { configValue: '5' };
          if (args.where.configKey === 'REMINDER_INTERVAL_2')
            return { configValue: '10' };
          if (args.where.configKey === 'REMINDER_INTERVAL_3')
            return { configValue: '15' };
          return null;
        },
      );

      mockPrismaService.notification.findMany.mockResolvedValue([
        { id: 'notif-1', userId: 'user-123', status: 'Sent', sentAt },
      ]);

      // No Level 1, 2, or 3 tracking exist
      mockPrismaService.escalationTracking.findFirst.mockResolvedValue(null);
      mockPrismaService.escalationTracking.create.mockResolvedValue({});

      // Mock queueAlert on service
      const queueSpy = jest.spyOn(service, 'queueAlert').mockResolvedValue({});

      await worker.sweepEscalations();

      expect(mockPrismaService.escalationTracking.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          notificationId: 'notif-1',
          escalationLevel: 1,
          targetUserId: 'user-123',
        }),
      });

      expect(queueSpy).toHaveBeenCalledWith(
        'USER_REMINDER_LEVEL_1',
        'user-123',
        expect.stringContaining('Reminder: Pending Case Assignment'),
        expect.any(String),
        expect.objectContaining({ parentNotificationId: 'notif-1' }),
      );
    });

    it('should trigger Level 2 Urgent User Reminder (>= 10m)', async () => {
      const sentAt = new Date(Date.now() - 11 * 60 * 1000); // 11 minutes ago
      mockPrismaService.notification.findMany.mockResolvedValue([
        { id: 'notif-1', userId: 'user-123', status: 'Sent', sentAt },
      ]);

      // Level 1 exists, Level 2 does not exist
      mockPrismaService.escalationTracking.findFirst.mockImplementation(
        async (args) => {
          if (args.where.escalationLevel === 2) return null;
          return { id: 'track-1' };
        },
      );
      mockPrismaService.escalationTracking.create.mockResolvedValue({});

      const queueSpy = jest.spyOn(service, 'queueAlert').mockResolvedValue({});

      await worker.sweepEscalations();

      expect(mockPrismaService.escalationTracking.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          notificationId: 'notif-1',
          escalationLevel: 2,
          targetUserId: 'user-123',
        }),
      });

      expect(queueSpy).toHaveBeenCalledWith(
        'USER_REMINDER_LEVEL_2',
        'user-123',
        expect.stringContaining('URGENT REMINDER'),
        expect.any(String),
        expect.objectContaining({ parentNotificationId: 'notif-1' }),
      );
    });

    it('should trigger Level 3 Supervisor Alert & Reassignment (>= 15m)', async () => {
      const sentAt = new Date(Date.now() - 16 * 60 * 1000); // 16 minutes ago
      const mockNotif = {
        id: 'notif-1',
        userId: 'user-123',
        status: 'Sent',
        sentAt,
        payload: JSON.stringify({ data: { assignmentId: 'assign-uuid-123' } }),
      };

      mockPrismaService.notification.findMany.mockResolvedValue([mockNotif]);

      // Level 1, 2 exist, Level 3 does not
      mockPrismaService.escalationTracking.findFirst.mockImplementation(
        async (args) => {
          if (args.where.escalationLevel === 3) return null;
          return { id: 'track-1' };
        },
      );
      mockPrismaService.escalationTracking.create.mockResolvedValue({});

      // Mock updateStatus and find supervisors
      const updateStatusSpy = jest
        .spyOn(service, 'updateStatus')
        .mockResolvedValue({} as any);
      mockPrismaService.staff.findFirst.mockResolvedValue({
        id: 'staff-1',
        departmentId: 'dept-1',
      });
      mockPrismaService.user.findMany.mockResolvedValue([
        { id: 'supervisor-1', isActive: true, role: { name: 'Supervisor' } },
      ]);
      mockPrismaService.notificationEscalation.create = jest
        .fn()
        .mockResolvedValue({});

      const queueSpy = jest.spyOn(service, 'queueAlert').mockResolvedValue({});

      await worker.sweepEscalations();

      expect(mockPrismaService.escalationTracking.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          notificationId: 'notif-1',
          escalationLevel: 3,
          targetUserId: 'user-123',
        }),
      });

      expect(mockPrismaService.notification.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'notif-1' },
          data: expect.objectContaining({ status: 'Escalated' }),
        }),
      );
      expect(queueSpy).toHaveBeenCalledWith(
        'SUPERVISOR_ESCALATION',
        'supervisor-1',
        expect.stringContaining('URGENT SLA BREACH'),
        expect.any(String),
        expect.any(Object),
      );

      // Verify that reassign is triggered on RouterService
      expect(routerService.reassign).toHaveBeenCalledWith(
        'assign-uuid-123',
        'user-123',
        expect.stringContaining('SLA Breach: 15-minute response timeout'),
      );
    });
  });

  describe('Notification Preferences & Auditing', () => {
    it('should fetch user preferences', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'user-123',
        soundEnabled: true,
        vibrationEnabled: false,
      });

      const result = await service.getPreferences('user-123');

      expect(result).toEqual({
        sound_enabled: true,
        vibration_enabled: false,
        soundEnabled: true,
        vibrationEnabled: false,
      });
      expect(mockPrismaService.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        select: { soundEnabled: true, vibrationEnabled: true },
      });
    });

    it('should throw NotFoundException when fetching preferences of missing user', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      await expect(service.getPreferences('missing-user')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should update user preferences', async () => {
      mockPrismaService.user.update.mockResolvedValue({
        soundEnabled: false,
        vibrationEnabled: true,
      });

      const result = await service.updatePreferences('user-123', {
        sound_enabled: false,
        vibration_enabled: true,
      });

      expect(result).toEqual({
        sound_enabled: false,
        vibration_enabled: true,
        soundEnabled: false,
        vibrationEnabled: true,
      });
      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        data: { soundEnabled: false, vibrationEnabled: true },
        select: { soundEnabled: true, vibrationEnabled: true },
      });
    });

    it('should log audit events on status transition', async () => {
      const mockNotif = {
        id: 'notif-1',
        userId: 'user-123',
        status: 'Created',
      };
      mockPrismaService.notification.findUnique.mockResolvedValue(mockNotif);
      mockPrismaService.notification.update.mockResolvedValue({
        ...mockNotif,
        status: 'Sent',
      });

      await service.updateStatus('notif-1', 'Sent');

      expect(mockAuditService.logEvent).toHaveBeenCalledWith(
        'Notification Sent',
        'user-123',
        { notificationId: 'notif-1', status: 'Sent' },
        expect.stringContaining('successfully sent'),
      );
    });
  });

  describe('Queue Failure & Fallbacks', () => {
    it('should handle queue.add failure by falling back to WS broadcast and logging system health log', async () => {
      const mockUser = { id: 'user-1', fcmToken: 'fcm-token-123' };
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.notification.create.mockResolvedValue({
        id: 'notif-fail',
        status: 'Created',
      });
      mockPrismaService.notification.findUnique.mockResolvedValue({
        id: 'notif-fail',
        status: 'Failed',
      });

      // Mock queue.add to throw error
      mockQueue.add.mockRejectedValueOnce(
        new Error('Queue connection offline'),
      );

      // Spy on updateStatus to handle transitions
      jest
        .spyOn(service, 'updateStatus')
        .mockResolvedValue({ id: 'notif-fail', status: 'Failed' } as any);

      const result = await service.queueAlert(
        'ALERT',
        'user-1',
        'Title',
        'Body',
      );

      expect(mockQueue.add).toHaveBeenCalled();
      expect(service.updateStatus).toHaveBeenCalledWith('notif-fail', 'Failed');
      expect(gateway.broadcast).toHaveBeenCalledWith(
        'notification_fallback',
        expect.objectContaining({
          notificationId: 'notif-fail',
          error: 'Queue connection offline',
        }),
      );
      expect(prisma.systemHealthLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            serviceName: 'NotificationService',
            status: 'Unhealthy',
          }),
        }),
      );
      expect(result.status).toBe('Failed');
    });
  });

  describe('findAllForUser and findOne', () => {
    it('should paginate notifications for user with optional search query', async () => {
      mockPrismaService.notification.findMany.mockResolvedValue([
        { id: 'notif-1', title: 'test alert' },
      ]);
      mockPrismaService.notification.count.mockResolvedValue(1);

      const result = await service.findAllForUser('user-1', 1, 10, 'alert');

      expect(prisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              expect.objectContaining({ userId: 'user-1' }),
            ]),
          }),
        }),
      );
      expect(result.meta.total).toBe(1);
    });

    it('should find individual notification details', async () => {
      mockPrismaService.notification.findUnique.mockResolvedValue({
        id: 'n-1',
        userId: 'user-1',
      });
      const result = await service.findOne('n-1', 'user-1');
      expect(result.id).toBe('n-1');
    });

    it('should throw ForbiddenException if user does not own notification', async () => {
      mockPrismaService.notification.findUnique.mockResolvedValue({
        id: 'n-1',
        userId: 'user-2',
      });
      await expect(service.findOne('n-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('acknowledgeNotification without payload ID fallback', () => {
    it('should resolve assignment ID from staff active procedure if payload empty', async () => {
      const mockNotif = {
        id: 'notif-1',
        userId: 'user-staff',
        status: 'Sent',
        payload: null,
      };
      mockPrismaService.notification.findUnique.mockResolvedValue(mockNotif);
      jest
        .spyOn(service, 'updateStatus')
        .mockResolvedValue({ ...mockNotif, status: 'Acknowledged' } as any);
      mockPrismaService.user.findUnique.mockResolvedValue({ id: 'user-staff' });
      mockPrismaService.staff.findFirst.mockResolvedValue({ id: 'staff-123' });
      mockPrismaService.assignment.findFirst.mockResolvedValue({
        id: 'assign-active',
      });

      const result = await service.acknowledgeNotification(
        'notif-1',
        'user-staff',
        'Accept',
      );

      expect(mockPrismaService.staff.findFirst).toHaveBeenCalledWith({
        where: { userId: 'user-staff' },
      });
      expect(mockPrismaService.assignment.findFirst).toHaveBeenCalledWith({
        where: { assignedStaffId: 'staff-123', status: 'Sent' },
      });
      expect(assignmentsService.accept).toHaveBeenCalledWith(
        'user-staff',
        'assign-active',
      );
      expect(result.success).toBe(true);
    });
  });

  describe('Device Registrations & Mock Alerts', () => {
    it('should register browser device using transactional upsert', async () => {
      mockPrismaService.user.update.mockResolvedValue({});
      mockPrismaService.notificationDevice.findUnique = jest
        .fn()
        .mockResolvedValue(null);
      mockPrismaService.notificationDevice.create = jest
        .fn()
        .mockResolvedValue({ deviceId: 'dev-1' });

      const result = await service.registerDevice('user-1', {
        deviceId: 'dev-1',
        fcmToken: 'fcm-new',
        browserType: 'Chrome',
        operatingSystem: 'Windows',
      });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { fcmToken: 'fcm-new' },
      });
      expect(mockPrismaService.notificationDevice.create).toHaveBeenCalled();
      expect(result.deviceId).toBe('dev-1');
    });

    it('should throw BadRequestException if FCM token is missing in registration', async () => {
      await expect(
        service.registerDevice('user-1', {
          deviceId: 'dev-1',
          fcmToken: '',
          browserType: 'Chrome',
          operatingSystem: 'Windows',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should queue mock alert successfully', async () => {
      jest
        .spyOn(service, 'queueAlert')
        .mockResolvedValue({ id: 'mock-alert' } as any);
      const result = await service.sendMockAlert('user-1');
      expect(service.queueAlert).toHaveBeenCalledWith(
        'SYSTEM_TEST',
        'user-1',
        expect.any(String),
        expect.any(String),
        expect.any(Object),
      );
      expect(result.id).toBe('mock-alert');
    });
  });
});
