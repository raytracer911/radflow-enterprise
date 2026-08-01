import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from './notification.service';

@Injectable()
export class LeaveReminderWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LeaveReminderWorker.name);
  private intervalId: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  onModuleInit() {
    this.logger.log(
      'Leave Expiry Reminder Worker initialized. Sweeping every 60 seconds.',
    );
    this.intervalId = setInterval(
      () => this.sweepLeaveExpiryReminders(),
      60000,
    );
  }

  onModuleDestroy() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
  }

  private async isNotificationSent(
    userId: string,
    type: string,
    leaveRequestId: string,
  ): Promise<boolean> {
    const count = await this.prisma.notification.count({
      where: {
        userId,
        notificationType: type,
        payload: {
          contains: leaveRequestId,
        },
      },
    });
    return count > 0;
  }

  async sweepLeaveExpiryReminders() {
    try {
      const now = new Date();
      // Check for approved leave requests expiring in the next 24 hours
      const targetTime = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      const expiringLeaves = await this.prisma.leaveRequest.findMany({
        where: {
          status: 'Approved',
          endDate: {
            gte: now,
            lte: targetTime,
          },
          isActive: true,
        },
        include: {
          staff: true,
        },
      });

      for (const leave of expiringLeaves) {
        const staff = leave.staff;
        if (!staff || !staff.userId) continue;

        const sent = await this.isNotificationSent(
          staff.userId,
          'LEAVE_EXPIRY_REMINDER',
          leave.id,
        );
        if (!sent) {
          this.logger.log(
            `Dispatching leave expiry alert to user: ${staff.userId}`,
          );
          // Send notification (Medium priority)
          await this.notificationService.queueAlert(
            'ntf017', // Leave Approved template fallback or custom event type
            staff.userId,
            'Leave Period Expiring Soon',
            `Your approved leave of type ${leave.leaveType} is expiring tomorrow. Please prepare to resume shifts.`,
            { leaveRequestId: leave.id, type: 'LEAVE_EXPIRY_REMINDER' },
          );
        }
      }
    } catch (err: any) {
      this.logger.error(
        `Error sweeping leave expiry reminders: ${err.message || err}`,
        err.stack,
      );
    }
  }
}
