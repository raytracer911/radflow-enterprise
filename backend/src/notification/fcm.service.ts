import {
  Injectable,
  OnModuleInit,
  Logger,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { initializeApp, getApps, App, cert } from 'firebase-admin/app';
import { FcmNotificationBroker } from './fcm-notification.broker';
import { NotificationPayloadDto } from './dto/notification-payload.dto';
import { NotificationService } from './notification.service';

@Injectable()
export class FcmService implements OnModuleInit {
  private readonly logger = new Logger(FcmService.name);
  private firebaseApp: App | null = null;

  constructor(
    private prisma: PrismaService,
    private broker: FcmNotificationBroker,
    @Inject(forwardRef(() => NotificationService))
    private notificationService: NotificationService,
  ) {}

  onModuleInit() {
    try {
      if (getApps().length === 0) {
        // Initialize Firebase Admin with a dummy configuration fallback.
        this.firebaseApp = initializeApp({
          credential: cert({
            projectId: 'radflow-enterprise',
            clientEmail: 'fcm-admin@radflow-enterprise.iam.gserviceaccount.com',
            privateKey:
              '-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQ...', // mock key
          }),
        });
        this.logger.log(
          'Firebase Admin SDK initialized successfully (with fallback dummy credentials).',
        );
      } else {
        this.firebaseApp = getApps()[0];
      }
    } catch (err: any) {
      this.logger.warn(
        `Firebase Admin SDK failed to initialize: ${err.message}`,
      );
    }
  }

  async sendNotification(
    notificationId: string,
    token: string,
    title: string,
    body: string,
    dataPayload: Record<string, string> = {},
  ): Promise<string> {
    this.logger.log(
      `Dispatching FCM alert to token: ${token.substring(0, 10)}...`,
    );

    // Fetch retry limit
    const retryConfig = await this.prisma.systemConfig.findFirst({
      where: {
        OR: [
          {
            configKey: {
              equals: 'NOTIFICATION_RETRY_COUNT',
              mode: 'insensitive',
            },
          },
          { key: { equals: 'NOTIFICATION_RETRY_COUNT', mode: 'insensitive' } },
        ],
      },
    });
    const maxAttempts = retryConfig
      ? parseInt(retryConfig.configValue || retryConfig.value || '3', 10)
      : 3;

    const payloadDto = new NotificationPayloadDto();
    payloadDto.title = title;
    payloadDto.body = body;
    payloadDto.priority = (dataPayload.priority as any) || 'NORMAL';
    payloadDto.type = (dataPayload.type as any) || 'INFORMATIONAL';
    payloadDto.entityId = dataPayload.entityId || notificationId;

    let attempts = 0;
    let lastError: any = null;
    let messageId: string | null = null;

    while (attempts < maxAttempts) {
      try {
        attempts++;
        this.logger.log(
          `FCM dispatch attempt ${attempts} of ${maxAttempts} for notification ${notificationId}`,
        );
        messageId = await this.broker.send(token, payloadDto);
        break; // Success!
      } catch (err: any) {
        lastError = err;
        this.logger.warn(
          `FCM dispatch attempt ${attempts} failed: ${err.message}`,
        );
        if (attempts < maxAttempts) {
          // brief delay between retries
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    }

    if (messageId) {
      // Update messageId first to persist FCM reference, then execute validated transition
      await this.prisma.notification.update({
        where: { id: notificationId },
        data: { messageId },
      });
      await this.notificationService.updateStatus(notificationId, 'Sent');

      this.logger.log(
        `Notification ${notificationId} successfully sent after ${attempts} attempts. FCM ID: ${messageId}`,
      );
      return messageId;
    } else {
      this.logger.error(
        `FCM dispatch failed after ${maxAttempts} attempts for notification ${notificationId}: ${lastError?.message}`,
      );

      try {
        await this.notificationService.updateStatus(notificationId, 'Failed');
      } catch (innerErr: any) {
        this.logger.error(
          `Failed to update status to Failed: ${innerErr.message}`,
        );
      }

      // Append the error reason to system health logs
      try {
        await this.prisma.systemHealthLog.create({
          data: {
            serviceName: 'FcmService',
            status: 'Unhealthy',
            details: {
              notificationId,
              error:
                lastError?.message ||
                `FCM dispatch failed after ${maxAttempts} attempts`,
              attempts,
            },
          },
        });
      } catch (healthLogErr: any) {
        this.logger.error(
          `Failed to create system health log: ${healthLogErr.message}`,
        );
      }

      throw (
        lastError ||
        new Error(`FCM dispatch failed after ${maxAttempts} attempts`)
      );
    }
  }
}
