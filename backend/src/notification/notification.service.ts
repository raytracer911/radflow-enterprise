import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { AppGateway } from '../websocket/app.gateway';
import { AssignmentsService } from '../users/assignments.service';
import { AuditService } from '../audit/audit.service';
import { getTemplate } from './notification-templates';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectQueue('notification-queue')
    private readonly notificationQueue: Queue,
    private readonly prisma: PrismaService,
    private readonly gateway: AppGateway,
    @Inject(forwardRef(() => AssignmentsService))
    private readonly assignmentsService: AssignmentsService,
    private readonly auditService: AuditService,
  ) {}

  async queueAlert(
    eventType: string,
    userId: string,
    title?: string,
    body?: string,
    dataPayload: Record<string, any> = {},
  ): Promise<any> {
    this.logger.log(`Queueing ${eventType} alert for user: ${userId}`);

    // Fetch user token
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      this.logger.warn(`Cannot queue alert. User ${userId} not found.`);
      return;
    }

    const template = getTemplate(eventType);
    let finalTitle = title;
    let finalBody = body;
    let priority = 'NORMAL';
    let category = 'NORMAL';

    if (template) {
      finalTitle = title || template.title;
      finalBody = body || template.body;
      priority = template.priority.toUpperCase();
      category = template.priority.toUpperCase();
    } else {
      // Fallback priority mapping based on event type name
      const lowerType = eventType.toLowerCase();
      if (
        lowerType.includes('emergency') ||
        lowerType.includes('critical') ||
        lowerType.includes('database_service_failure') ||
        lowerType.includes('ris_connection_failure') ||
        lowerType.includes('backup_failed')
      ) {
        priority = 'CRITICAL';
        category = 'CRITICAL';
      } else if (
        lowerType.includes('theatre') ||
        lowerType.includes('carm') ||
        lowerType.includes('warning') ||
        lowerType.includes('hl7') ||
        lowerType.includes('routing_escalation')
      ) {
        priority = 'HIGH';
        category = 'HIGH';
      } else if (
        lowerType.includes('leave') ||
        lowerType.includes('shift') ||
        lowerType.includes('normal')
      ) {
        priority = 'MEDIUM';
        category = 'MEDIUM';
      } else {
        priority = 'LOW';
        category = 'LOW';
      }
      finalTitle = title || eventType;
      finalBody = body || '';
    }

    const payloadString = JSON.stringify({
      title: finalTitle,
      body: finalBody,
      data: dataPayload,
    });

    // 1. Create database notification record (starts in 'Created' state)
    const notification = await this.prisma.notification.create({
      data: {
        eventType,
        payload: payloadString,
        deliveryStatus: 'Created',
        userId,
        notificationType: eventType,
        title: finalTitle,
        body: finalBody,
        status: 'Created',
        priority,
        category,
      },
    });

    // Broadcast system-wide real-time event matching client events
    this.gateway.broadcast('Notification Created', notification);
    this.gateway.broadcast('notification_created', notification);
    this.gateway.broadcast('notification_sent', notification);

    if (!user.fcmToken) {
      this.logger.log(
        `User ${userId} has no registered FCM token. Delivering via real-time in-app WebSocket and feed.`,
      );
      await this.updateStatus(notification.id, 'Sent');
      return this.prisma.notification.findUnique({
        where: { id: notification.id },
      });
    }

    try {
      // Determine retry limits based on priority (Critical = 5, High/Medium = 3, Low = 1)
      const attempts =
        priority === 'CRITICAL'
          ? 5
          : priority === 'HIGH' || priority === 'MEDIUM'
            ? 3
            : 1;

      // 2. Add job to BullMQ queue with custom retry backoff Strategy
      await this.notificationQueue.add(
        'send-alert',
        {
          notificationId: notification.id,
          token: user.fcmToken,
          title: finalTitle,
          body: finalBody,
          dataPayload: {
            ...dataPayload,
            notificationId: notification.id,
            priority,
          },
        },
        {
          attempts,
          backoff:
            attempts > 1
              ? {
                  type: 'custom',
                }
              : undefined,
        },
      );

      // Transition notification status to 'Queued'
      await this.updateStatus(notification.id, 'Queued');
      this.logger.log(
        `Successfully added notification ${notification.id} to BullMQ queue.`,
      );
    } catch (err: any) {
      this.logger.error(
        `BullMQ queue delivery failed for notification ${notification.id}: ${err.message || err}`,
      );

      // Fallback: update status to Failed
      await this.updateStatus(notification.id, 'Failed');

      // Broadcast fallback alert over WebSocket so the user still receives it in real-time
      this.gateway.broadcast('notification_fallback', {
        notificationId: notification.id,
        title: finalTitle,
        body: finalBody,
        userId,
        error: err.message || String(err),
      });

      // Write to SystemHealthLog
      try {
        await this.prisma.systemHealthLog.create({
          data: {
            serviceName: 'NotificationService',
            status: 'Unhealthy',
            details: {
              notificationId: notification.id,
              error: err.message || String(err),
              action: 'fallback_ws_broadcast',
            },
          },
        });
      } catch (healthLogErr: any) {
        this.logger.error(
          `Failed to create system health log: ${healthLogErr.message}`,
        );
      }
    }

    return this.prisma.notification.findUnique({
      where: { id: notification.id },
    });
  }

  // Fetch paginated user-specific notifications
  async findAllForUser(
    userId: string,
    page: number,
    limit: number,
    search?: string,
  ) {
    const skip = (page - 1) * limit;
    const take = limit;

    const userFilter = {
      OR: [{ userId }, { userId: null }],
    };

    let where: any = userFilter;
    if (search && search.trim() !== '') {
      where = {
        AND: [
          userFilter,
          {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { body: { contains: search, mode: 'insensitive' } },
              { notificationType: { contains: search, mode: 'insensitive' } },
            ],
          },
        ],
      };
    }

    const [notifications, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        skip,
        take,
        orderBy: { sentAt: 'desc' },
      }),
      this.prisma.notification.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      notifications,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  // Fetch individual notification details
  async findOne(id: string, userId: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });

    if (!notification) {
      throw new NotFoundException(`Notification with ID ${id} not found`);
    }

    if (notification.userId !== userId) {
      throw new ForbiddenException(
        'Access denied: You do not own this notification',
      );
    }

    return notification;
  }

  // Flip status flag to 'Viewed' and record the viewed timestamp
  async markAsRead(id: string, userId: string) {
    return this.updateStatus(id, 'Viewed', userId);
  }

  validateStatusTransition(currentStatus: string, newStatus: string) {
    let current = currentStatus;
    if (current === 'Unread') current = 'Created';
    if (current === 'Read') current = 'Viewed';

    let target = newStatus;
    if (target === 'Unread') target = 'Created';
    if (target === 'Read') target = 'Viewed';

    // Self transitions or no-op transitions are allowed
    if (current === target) return;

    const validTransitions: Record<string, string[]> = {
      Created: ['Queued', 'Sent', 'Delivered', 'Viewed', 'Acknowledged', 'Failed'],
      Queued: ['Sent', 'Failed'],
      Sent: ['Delivered', 'Failed', 'Viewed', 'Acknowledged', 'Escalated'],
      Delivered: ['Viewed', 'Failed', 'Acknowledged', 'Escalated'],
      Viewed: ['Acknowledged', 'Escalated', 'Failed'],
      Escalated: ['Viewed', 'Acknowledged', 'Failed'],
      Failed: ['Viewed', 'Acknowledged', 'Sent'],
      Acknowledged: ['Viewed'],
    };

    const allowed = validTransitions[current] || [];
    if (!allowed.includes(target)) {
      throw new BadRequestException(
        `Invalid status transition from ${currentStatus} to ${newStatus}`,
      );
    }
  }

  async updateStatus(id: string, newStatus: string, userId?: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });
    if (!notification) {
      throw new NotFoundException(`Notification with ID ${id} not found`);
    }

    if (userId && notification.userId !== userId) {
      throw new ForbiddenException(
        'Access denied: You do not own this notification',
      );
    }

    this.validateStatusTransition(notification.status, newStatus);

    const updateData: any = { status: newStatus };
    const now = new Date();

    if (newStatus === 'Sent') {
      updateData.sentTime = now;
      updateData.sentAt = now;
      updateData.deliveryStatus = 'Sent';
      await this.auditService
        .logEvent(
          'Notification Sent',
          notification.userId,
          { notificationId: id, status: newStatus },
          `Notification ${id} successfully sent.`,
        )
        .catch(() => {});
    } else if (newStatus === 'Delivered') {
      updateData.deliveredTime = now;
      updateData.deliveryStatus = 'Delivered';
    } else if (newStatus === 'Viewed' || newStatus === 'Read') {
      updateData.viewedTime = now;
      updateData.readAt = now;
      updateData.deliveryStatus = 'Read';
      updateData.status = 'Viewed';
      await this.auditService
        .logEvent(
          'Notification Viewed',
          notification.userId,
          { notificationId: id, status: 'Viewed' },
          `Notification ${id} viewed by user.`,
        )
        .catch(() => {});
    } else if (newStatus === 'Acknowledged') {
      updateData.acknowledgedTime = now;
      updateData.acknowledgedAt = now;
      updateData.deliveryStatus = 'Acknowledged';
      await this.auditService
        .logEvent(
          'Notification Acknowledged',
          notification.userId,
          { notificationId: id, status: newStatus },
          `Notification ${id} acknowledged by user.`,
        )
        .catch(() => {});
    } else if (newStatus === 'Queued') {
      updateData.deliveryStatus = 'Queued';
    } else if (newStatus === 'Failed') {
      updateData.deliveryStatus = 'Failed';
    } else if (newStatus === 'Escalated') {
      updateData.sentTime = now;
      updateData.sentAt = now;
      await this.auditService
        .logEvent(
          'Escalation Triggered',
          notification.userId,
          { notificationId: id, status: newStatus },
          `Notification ${id} escalated due to SLA breach.`,
        )
        .catch(() => {});
    }

    const updated = await this.prisma.notification.update({
      where: { id },
      data: updateData,
    });

    // Broadcast system-wide real-time events
    this.gateway.broadcast('Notification Updated', updated);
    this.gateway.broadcast('notification_updated', updated);

    if (newStatus === 'Escalated') {
      this.gateway.broadcast('Escalation Triggered', updated);
      this.gateway.broadcast('escalation_triggered', updated);
    }

    return updated;
  }

  async getFeedForUser(userId: string) {
    const notifications = await this.prisma.notification.findMany({
      where: {
        OR: [{ userId }, { userId: null }],
      },
      orderBy: { sentAt: 'desc' },
      take: 200,
    });

    const unread = notifications.filter((n) =>
      ['Created', 'Queued', 'Sent', 'Delivered', 'Unread'].includes(n.status),
    );
    const read = notifications.filter((n) =>
      ['Viewed', 'Acknowledged', 'Read'].includes(n.status),
    );
    const escalated = notifications.filter((n) => n.status === 'Escalated');

    return {
      unread,
      read,
      escalated,
    };
  }

  async getUnreadForUser(userId: string) {
    return this.prisma.notification.findMany({
      where: {
        OR: [{ userId }, { userId: null }],
        status: {
          in: ['Created', 'Queued', 'Sent', 'Delivered', 'Unread'],
        },
      },
      orderBy: { sentAt: 'desc' },
      take: 100,
    });
  }

  async acknowledgeNotification(
    id: string,
    userId: string,
    action: string,
    reason?: string,
  ) {
    // 1. Transition notification status to Acknowledged
    const updatedNotif = await this.updateStatus(id, 'Acknowledged', userId);

    // 2. Resolve linked assignment ID
    let assignmentId: string | null = null;
    if (updatedNotif.payload) {
      try {
        const parsed = JSON.parse(updatedNotif.payload);
        assignmentId =
          parsed.data?.assignmentId ||
          parsed.assignmentId ||
          parsed.entityId ||
          null;
      } catch (e) {
        // ignore
      }
    }

    if (!assignmentId) {
      const staff = await this.prisma.staff.findFirst({ where: { userId } });
      if (staff) {
        const activeAssignment = await this.prisma.assignment.findFirst({
          where: { assignedStaffId: staff.id, status: 'Sent' },
        });
        if (activeAssignment) {
          assignmentId = activeAssignment.id;
        }
      }
    }

    if (assignmentId) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        include: { role: true },
      });
      const actorId = user?.id || userId;

      if (action.toUpperCase() === 'ACCEPT') {
        await this.assignmentsService.accept(actorId, assignmentId);
      } else if (action.toUpperCase() === 'REJECT') {
        await this.assignmentsService.reject(actorId, assignmentId, reason);
      } else {
        throw new BadRequestException(
          `Invalid action for assignment acknowledgement: ${action}`,
        );
      }
    } else {
      this.logger.warn(
        `No active assignment found to acknowledge for notification ${id}`,
      );
    }

    return {
      success: true,
      message: 'Notification acknowledged successfully',
      releaseAudio: true,
    };
  }

  // Bind browser or mobile endpoint key to active user profile
  async registerDevice(
    userId: string,
    data: {
      deviceId: string;
      fcmToken: string;
      browserType: string;
      operatingSystem: string;
      platform?: string;
      deviceName?: string;
    },
  ) {
    if (!data.fcmToken) {
      throw new BadRequestException('FCM registration token is required');
    }

    const deviceId = data.deviceId;

    return this.prisma.$transaction(async (tx) => {
      // 1. Set main user FCM token
      await tx.user.update({
        where: { id: userId },
        data: { fcmToken: data.fcmToken },
      });

      // 2. Add or update NotificationDevice
      const existing = await tx.notificationDevice.findUnique({
        where: { deviceId },
      });

      const deviceType =
        data.deviceId.toLowerCase().includes('mobile') ||
        data.operatingSystem.toLowerCase().includes('android') ||
        data.operatingSystem.toLowerCase().includes('ios')
          ? 'MOBILE'
          : 'DESKTOP';
      const platform =
        data.platform ||
        (data.operatingSystem.toLowerCase().includes('android')
          ? 'ANDROID'
          : data.operatingSystem.toLowerCase().includes('ios')
            ? 'IOS'
            : 'CHROME');

      if (existing) {
        return tx.notificationDevice.update({
          where: { deviceId },
          data: {
            fcmToken: data.fcmToken,
            userId,
            browserType: data.browserType,
            operatingSystem: data.operatingSystem,
            deviceName: data.browserType,
            platform,
            deviceType,
            lastSeen: new Date(),
            lastSeenAt: new Date(),
          },
        });
      } else {
        return tx.notificationDevice.create({
          data: {
            deviceId,
            userId,
            fcmToken: data.fcmToken,
            browserType: data.browserType,
            operatingSystem: data.operatingSystem,
            deviceName: data.browserType,
            platform,
            deviceType,
            lastSeen: new Date(),
            lastSeenAt: new Date(),
          },
        });
      }
    });
  }

  // Send real-time mock test alert payload
  async sendMockAlert(userId: string) {
    return this.queueAlert(
      'SYSTEM_TEST',
      userId,
      'Test Alert Notification',
      'This is a real-time mock alert segment dispatched for channel validation.',
      {
        testTriggeredAt: new Date().toISOString(),
        mockStatus: 'OK',
      },
    );
  }

  async getPreferences(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        soundEnabled: true,
        vibrationEnabled: true,
      },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    return {
      sound_enabled: user.soundEnabled,
      vibration_enabled: user.vibrationEnabled,
      soundEnabled: user.soundEnabled,
      vibrationEnabled: user.vibrationEnabled,
    };
  }

  async updatePreferences(userId: string, data: any) {
    const soundEnabled =
      data.sound_enabled !== undefined ? data.sound_enabled : data.soundEnabled;
    const vibrationEnabled =
      data.vibration_enabled !== undefined
        ? data.vibration_enabled
        : data.vibrationEnabled;

    const updateData: any = {};
    if (soundEnabled !== undefined) updateData.soundEnabled = soundEnabled;
    if (vibrationEnabled !== undefined)
      updateData.vibrationEnabled = vibrationEnabled;

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        soundEnabled: true,
        vibrationEnabled: true,
      },
    });

    return {
      sound_enabled: updated.soundEnabled,
      vibration_enabled: updated.vibrationEnabled,
      soundEnabled: updated.soundEnabled,
      vibrationEnabled: updated.vibrationEnabled,
    };
  }

  // Deregister / remove a device
  async deleteDevice(userId: string, id: string) {
    const device = await this.prisma.notificationDevice.findFirst({
      where: {
        id,
        userId,
      },
    });

    if (!device) {
      throw new NotFoundException(`Device registration not found`);
    }

    return this.prisma.notificationDevice.delete({
      where: { id },
    });
  }
}
