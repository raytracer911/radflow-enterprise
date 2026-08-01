import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from './notification.service';

@Injectable()
export class ShiftReminderWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ShiftReminderWorker.name);
  private intervalId: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  onModuleInit() {
    this.logger.log(
      'Shift Reminder Worker initialized. Sweeping every 30 seconds.',
    );
    this.intervalId = setInterval(() => this.sweepShiftReminders(), 30000);
  }

  onModuleDestroy() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
  }

  private async isNotificationSent(
    userId: string,
    type: string,
    shiftId: string,
  ): Promise<boolean> {
    const count = await this.prisma.notification.count({
      where: {
        userId,
        notificationType: type,
        payload: {
          contains: shiftId,
        },
      },
    });
    return count > 0;
  }

  async sweepShiftReminders() {
    try {
      const now = new Date();
      // Query staff shifts starting today or tomorrow
      const today = new Date(now);
      today.setUTCHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setUTCDate(today.getUTCDate() + 2); // check today and tomorrow

      const staffShifts = await this.prisma.staffShift.findMany({
        where: {
          shiftDate: {
            gte: today,
            lte: tomorrow,
          },
          isActive: true,
        },
        include: {
          staff: true,
          shift: true,
          shiftTemplate: true,
        },
      });

      for (const staffShift of staffShifts) {
        const staff = staffShift.staff;
        if (!staff || !staff.userId) continue;

        // Get time portion (TIME field in Postgres is represented as Date in JS)
        const timePart =
          staffShift.startTime ||
          staffShift.shift?.startTime ||
          staffShift.shiftTemplate?.startTime;
        if (!timePart) continue;

        // Combine shiftDate and startTime to get absolute start time
        const shiftStart = new Date(staffShift.shiftDate);
        shiftStart.setUTCHours(timePart.getUTCHours());
        shiftStart.setUTCMinutes(timePart.getUTCMinutes());
        shiftStart.setUTCSeconds(timePart.getUTCSeconds());
        shiftStart.setUTCMilliseconds(0);

        const timeDiff = shiftStart.getTime() - now.getTime();

        // 1. 12 Hours Reminder (Within a 15-minute margin)
        if (
          timeDiff > 0 &&
          Math.abs(timeDiff - 12 * 60 * 60 * 1000) <= 7.5 * 60 * 1000
        ) {
          const sent = await this.isNotificationSent(
            staff.userId,
            'SHIFT_REMINDER_12H',
            staffShift.id,
          );
          if (!sent) {
            this.logger.log(
              `Dispatching 12-hour shift reminder to user: ${staff.userId}`,
            );
            await this.notificationService.queueAlert(
              'ntf019', // Shift Assigned template key (Medium priority)
              staff.userId,
              'Upcoming Shift Reminder (12h)',
              `Your assigned shift is starting in 12 hours at ${shiftStart.toLocaleTimeString()}.`,
              { staffShiftId: staffShift.id, type: 'SHIFT_REMINDER_12H' },
            );
          }
        }

        // 2. 1 Hour Reminder (Within a 5-minute margin)
        if (
          timeDiff > 0 &&
          Math.abs(timeDiff - 1 * 60 * 60 * 1000) <= 2.5 * 60 * 1000
        ) {
          const sent = await this.isNotificationSent(
            staff.userId,
            'SHIFT_REMINDER_1H',
            staffShift.id,
          );
          if (!sent) {
            this.logger.log(
              `Dispatching 1-hour shift reminder to user: ${staff.userId}`,
            );
            await this.notificationService.queueAlert(
              'ntf019',
              staff.userId,
              'Upcoming Shift Reminder (1h)',
              `Your assigned shift is starting in 1 hour. Please prepare to check-in.`,
              { staffShiftId: staffShift.id, type: 'SHIFT_REMINDER_1H' },
            );
          }
        }

        // 3. 15 Minutes Reminder (Within a 3-minute margin)
        if (
          timeDiff > 0 &&
          Math.abs(timeDiff - 15 * 60 * 1000) <= 1.5 * 60 * 1000
        ) {
          const sent = await this.isNotificationSent(
            staff.userId,
            'SHIFT_REMINDER_15M',
            staffShift.id,
          );
          if (!sent) {
            this.logger.log(
              `Dispatching 15-minute shift reminder to user: ${staff.userId}`,
            );
            await this.notificationService.queueAlert(
              'ntf019',
              staff.userId,
              'Upcoming Shift Reminder (15m)',
              `URGENT: Your shift starts in 15 minutes. Please check-in immediately.`,
              { staffShiftId: staffShift.id, type: 'SHIFT_REMINDER_15M' },
            );
          }
        }
      }
    } catch (err: any) {
      this.logger.error(
        `Error sweeping shift reminders: ${err.message || err}`,
        err.stack,
      );
    }
  }
}
