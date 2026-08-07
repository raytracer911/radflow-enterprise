import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PrismaModule } from '../prisma/prisma.module';
import { FcmService } from './fcm.service';
import { FcmNotificationBroker } from './fcm-notification.broker';
import { NotificationService } from './notification.service';
import { NotificationProcessor } from './notification.processor';
import { NotificationEscalationWorker } from './notification-escalation.worker';
import { CarmCountdownWorker } from './carm-countdown.worker';
import { ShiftReminderWorker } from './shift-reminder.worker';
import { LeaveReminderWorker } from './leave-reminder.worker';
import { NotificationsController } from './notifications.controller';
import { DevicesController } from './devices.controller';
import { AssignmentsModule } from '../users/assignments.module';
import { RouterModule } from '../router/router.module';

@Module({
  imports: [
    PrismaModule,
    forwardRef(() => AssignmentsModule),
    forwardRef(() => RouterModule),
    BullModule.forRootAsync({
      useFactory: () => {
        if (process.env.USE_REDIS_MOCK === 'true') {
          const RedisMock = require('ioredis-mock');
          return {
            connection: new RedisMock(),
          };
        }
        if (process.env.REDIS_URL) {
          const url = new URL(process.env.REDIS_URL);
          return {
            connection: {
              host: url.hostname,
              port: parseInt(url.port || '6379', 10),
              username: url.username || undefined,
              password: url.password || undefined,
              tls: url.protocol === 'rediss:' ? {} : undefined,
              maxRetriesPerRequest: null,
              skipVersionCheck: true,
            },
          };
        }
        return {
          connection: {
            host: process.env.REDIS_HOST || 'localhost',
            port: parseInt(process.env.REDIS_PORT || '6379', 10),
            password: process.env.REDIS_PASSWORD || undefined,
            maxRetriesPerRequest: null,
            skipVersionCheck: true,
          },
        };
      },
    }),
    BullModule.registerQueue({
      name: 'notification-queue',
    }),
  ],
  controllers: [NotificationsController, DevicesController],
  providers: [
    FcmService,
    FcmNotificationBroker,
    NotificationService,
    NotificationProcessor,
    NotificationEscalationWorker,
    CarmCountdownWorker,
    ShiftReminderWorker,
    LeaveReminderWorker,
  ],
  exports: [NotificationService, FcmService, FcmNotificationBroker],
})
export class NotificationModule {}
