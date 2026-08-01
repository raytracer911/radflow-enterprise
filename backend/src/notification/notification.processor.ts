import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { FcmService } from './fcm.service';
import { Logger } from '@nestjs/common';

@Processor('notification-queue', {
  settings: {
    backoffStrategy(attemptsMade: number) {
      const schedule = [60000, 180000, 300000, 600000, 900000]; // 1m, 3m, 5m, 10m, 15m
      return schedule[Math.min(attemptsMade - 1, schedule.length - 1)];
    },
  },
})
export class NotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(private readonly fcmService: FcmService) {
    super();
  }

  async process(job: Job<any, any, string>): Promise<any> {
    this.logger.log(
      `Processing background notification job ${job.id} (Name: ${job.name})`,
    );
    const { notificationId, token, title, body, dataPayload } = job.data;

    try {
      await this.fcmService.sendNotification(
        notificationId,
        token,
        title,
        body,
        dataPayload,
      );
      this.logger.log(`Job ${job.id} processed successfully.`);
    } catch (err: any) {
      this.logger.error(
        `Job ${job.id} failed to process: ${err.message || err}`,
      );
      // Throwing tells BullMQ to retry the job according to configuration
      throw err;
    }
  }
}
