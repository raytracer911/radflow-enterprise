import { Injectable, Logger } from '@nestjs/common';
import { getMessaging, Message } from 'firebase-admin/messaging';
import { getApps } from 'firebase-admin/app';
import { NotificationPayloadDto } from './dto/notification-payload.dto';

@Injectable()
export class FcmNotificationBroker {
  private readonly logger = new Logger(FcmNotificationBroker.name);

  async send(
    fcmToken: string,
    payload: NotificationPayloadDto,
  ): Promise<string> {
    const serialized = JSON.stringify(payload);

    // Determine if external Firebase configuration is loaded.
    // In our container/sandbox test environment, this checks for the presence of the FIREBASE_CONFIG_LOADED environment variable,
    // or GOOGLE_APPLICATION_CREDENTIALS, or real credentials variables.
    const isFirebaseConfigLoaded =
      process.env.FIREBASE_CONFIG_LOADED === 'true' ||
      !!process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      (process.env.FIREBASE_PRIVATE_KEY &&
        process.env.FIREBASE_PRIVATE_KEY.length > 100);

    if (!isFirebaseConfigLoaded) {
      // Clean development mock fallback that prints the fully serialized payload string to terminal log
      this.logger.log(
        `[DEVELOPMENT MOCK FALLBACK] FCM configuration not loaded. Serialized payload: ${serialized}`,
      );
      return 'mock_msg_id_' + Date.now();
    }

    try {
      this.logger.log(
        `Directing push traffic to external Firebase channels for token: ${fcmToken.substring(0, 10)}...`,
      );

      if (getApps().length === 0) {
        throw new Error('Firebase Admin SDK has not been initialized');
      }

      const message: Message = {
        token: fcmToken,
        notification: {
          title: payload.title,
          body: payload.body,
        },
        data: {
          priority: payload.priority,
          type: payload.type,
          entityId: payload.entityId,
        },
        android: {
          priority: 'high',
          notification: {
            sound: 'default',
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
              badge: 1,
            },
          },
        },
        webpush: {
          notification: {
            icon: '/icon-192x192.png',
          },
        },
      };

      const messageId = await getMessaging().send(message);
      this.logger.log(
        `FCM push directed successfully. Message ID: ${messageId}`,
      );
      return messageId;
    } catch (err: any) {
      this.logger.error(
        `Failed to direct traffic to external push channel: ${err.message}`,
      );
      throw err;
    }
  }
}
