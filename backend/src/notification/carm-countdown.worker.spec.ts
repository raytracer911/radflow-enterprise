import { Test, TestingModule } from '@nestjs/testing';
import { CarmCountdownWorker } from './carm-countdown.worker';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from './notification.service';
import { AppGateway } from '../websocket/app.gateway';

describe('CarmCountdownWorker', () => {
  let worker: CarmCountdownWorker;
  let prisma: PrismaService;
  let notificationService: NotificationService;

  const mockPrismaService = {
    theatreRequest: {
      findMany: jest.fn(),
    },
    cArmRequest: {
      findMany: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    notification: {
      count: jest.fn(),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  const mockNotificationService = {
    queueAlert: jest.fn().mockResolvedValue({}),
  };

  const mockAppGateway = {
    broadcast: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.useFakeTimers();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CarmCountdownWorker,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: AppGateway, useValue: mockAppGateway },
      ],
    }).compile();

    worker = module.get<CarmCountdownWorker>(CarmCountdownWorker);
    prisma = module.get<PrismaService>(PrismaService);
    notificationService = module.get<NotificationService>(NotificationService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should be defined', () => {
    expect(worker).toBeDefined();
  });

  describe('onModuleInit and onModuleDestroy', () => {
    it('should set up and clear interval', () => {
      const setIntervalSpy = jest.spyOn(global, 'setInterval');
      const clearIntervalSpy = jest.spyOn(global, 'clearInterval');

      worker.onModuleInit();
      expect(setIntervalSpy).toHaveBeenCalled();

      worker.onModuleDestroy();
      expect(clearIntervalSpy).toHaveBeenCalled();
    });
  });

  describe('sweepCarmCountdowns', () => {
    it('should query theatre and carm requests and ignore them if no staff user', async () => {
      mockPrismaService.theatreRequest.findMany.mockResolvedValue([
        {
          id: 't-1',
          status: 'Scheduled',
          assignment: null, // no staff
        },
      ]);
      mockPrismaService.cArmRequest.findMany.mockResolvedValue([]);

      await worker.sweepCarmCountdowns();

      expect(prisma.theatreRequest.findMany).toHaveBeenCalled();
      expect(mockNotificationService.queueAlert).not.toHaveBeenCalled();
    });

    it('should trigger THEATRE_PREOP_60M alerts', async () => {
      const now = new Date();
      // Target incision time: exactly 60 minutes from now
      const scheduledDatetime = new Date(now.getTime() + 60 * 60 * 1000);

      mockPrismaService.theatreRequest.findMany.mockResolvedValue([
        {
          id: 't-1',
          procedureName: 'Knee replacement',
          theatreRoom: 'Room 3',
          scheduledDatetime,
          assignment: {
            staff: {
              userId: 'user-staff-1',
            },
          },
        },
      ]);
      mockPrismaService.cArmRequest.findMany.mockResolvedValue([]);
      // Notification not sent yet
      mockPrismaService.notification.count.mockResolvedValue(0);

      await worker.sweepCarmCountdowns();

      expect(mockNotificationService.queueAlert).toHaveBeenCalledWith(
        'THEATRE_PREOP_60M',
        'user-staff-1',
        'Upcoming Surgery Reminder (60m)',
        expect.stringContaining('Knee replacement'),
        { theatreRequestId: 't-1' },
      );
    });

    it('should trigger THEATRE_PREOP_30M and THEATRE_PREOP_15M alerts', async () => {
      const now = new Date();
      const scheduledDatetime30m = new Date(now.getTime() + 30 * 60 * 1000);
      const scheduledDatetime15m = new Date(now.getTime() + 15 * 60 * 1000);

      mockPrismaService.theatreRequest.findMany.mockResolvedValue([
        {
          id: 't-30m',
          procedureName: 'Procedure 1',
          theatreRoom: 'R1',
          scheduledDatetime: scheduledDatetime30m,
          assignment: {
            staff: { userId: 'user-30m' },
          },
        },
        {
          id: 't-15m',
          procedureName: 'Procedure 2',
          theatreRoom: 'R2',
          scheduledDatetime: scheduledDatetime15m,
          assignment: {
            staff: { userId: 'user-15m' },
          },
        },
      ]);
      mockPrismaService.cArmRequest.findMany.mockResolvedValue([]);
      mockPrismaService.notification.count.mockResolvedValue(0);

      await worker.sweepCarmCountdowns();

      expect(mockNotificationService.queueAlert).toHaveBeenCalledWith(
        'THEATRE_PREOP_30M',
        'user-30m',
        'Upcoming Surgery Reminder (30m)',
        expect.any(String),
        { theatreRequestId: 't-30m' },
      );

      expect(mockNotificationService.queueAlert).toHaveBeenCalledWith(
        'THEATRE_PREOP_15M',
        'user-15m',
        'Upcoming Surgery Urgent (15m)',
        expect.any(String),
        { theatreRequestId: 't-15m' },
      );
    });

    it('should trigger C-Arm 60m, 30m, and 15m alerts', async () => {
      const now = new Date();
      const scheduledDatetime60m = new Date(now.getTime() + 60 * 60 * 1000);
      const scheduledDatetime30m = new Date(now.getTime() + 30 * 60 * 1000);
      const scheduledDatetime15m = new Date(now.getTime() + 15 * 60 * 1000);

      mockPrismaService.theatreRequest.findMany.mockResolvedValue([]);
      mockPrismaService.cArmRequest.findMany.mockResolvedValue([
        {
          id: 'c-60m',
          theatreRoomId: 'Room A',
          scheduledIncisionTime: scheduledDatetime60m,
          assignedStaff: { userId: 'user-c-60m' },
        },
        {
          id: 'c-30m',
          theatreRoomId: 'Room B',
          scheduledIncisionTime: scheduledDatetime30m,
          assignedStaff: { userId: 'user-c-30m' },
        },
        {
          id: 'c-15m',
          theatreRoomId: 'Room C',
          scheduledIncisionTime: scheduledDatetime15m,
          assignedStaff: { userId: 'user-c-15m' },
        },
      ]);
      mockPrismaService.notification.count.mockResolvedValue(0);

      await worker.sweepCarmCountdowns();

      expect(mockNotificationService.queueAlert).toHaveBeenCalledWith(
        'CARM_PREOP_60M',
        'user-c-60m',
        'C-Arm Setup Reminder (60m)',
        expect.any(String),
        { cArmRequestId: 'c-60m' },
      );

      expect(mockNotificationService.queueAlert).toHaveBeenCalledWith(
        'CARM_PREOP_30M',
        'user-c-30m',
        'C-Arm Setup Reminder (30m)',
        expect.any(String),
        { cArmRequestId: 'c-30m' },
      );

      expect(mockNotificationService.queueAlert).toHaveBeenCalledWith(
        'CARM_PREOP_15M',
        'user-c-15m',
        'C-Arm Setup Urgent (15m)',
        expect.any(String),
        { cArmRequestId: 'c-15m' },
      );
    });

    it('should not queue alert if notification was already sent', async () => {
      const now = new Date();
      const scheduledDatetime = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      mockPrismaService.theatreRequest.findMany.mockResolvedValue([
        {
          id: 't-1',
          procedureName: 'Surgery',
          theatreRoom: 'R1',
          scheduledDatetime,
          assignment: {
            staff: { userId: 'user-1' },
          },
        },
      ]);
      mockPrismaService.cArmRequest.findMany.mockResolvedValue([]);
      // Notification already sent (returns count > 0)
      mockPrismaService.notification.count.mockResolvedValue(1);

      await worker.sweepCarmCountdowns();

      expect(mockNotificationService.queueAlert).not.toHaveBeenCalled();
    });
  });
});
