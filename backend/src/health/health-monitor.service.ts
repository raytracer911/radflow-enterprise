import { Injectable, Logger, OnModuleInit, Inject } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class HealthMonitorService implements OnModuleInit {
  private readonly logger = new Logger(HealthMonitorService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('notification-queue')
    private readonly notificationQueue: Queue,
    @Inject('REDIS_CLIENT') private readonly redis: Redis,
  ) {}

  onModuleInit() {
    this.logger.log(
      'Automated Health Monitor Service initialized. Running health check sweep every 60 seconds.',
    );
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async handleAutomatedHealthSweep() {
    this.logger.log('Executing automated 60-second health check sweep...');

    // 1. Verify Database
    let dbStatus = 'Healthy';
    let dbError = '';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (err: any) {
      dbStatus = 'Unhealthy';
      dbError = err.message || String(err);
      await this.logHealthIncident('Database', 'Critical', { error: dbError });
    }

    // 2. Verify Redis / Queue
    let redisStatus = 'Healthy';
    let redisError = '';
    try {
      if (typeof this.notificationQueue.getJobCounts === 'function') {
        await this.notificationQueue.getJobCounts();
      } else {
        await this.redis.ping();
      }
    } catch (err: any) {
      redisStatus = 'Unhealthy';
      redisError = err.message || String(err);
      await this.logHealthIncident('RedisQueue', 'Critical', {
        error: redisError,
      });
    }

    // 3. Verify Local Storage / Write Permission
    let storageStatus = 'Healthy';
    let storageError = '';
    try {
      const tempFile = path.resolve(
        process.cwd(),
        'health_check_monitor_temp.txt',
      );
      fs.writeFileSync(tempFile, 'health check OK', 'utf8');
      if (fs.existsSync(tempFile)) {
        fs.unlinkSync(tempFile);
      }
    } catch (err: any) {
      storageStatus = 'Unhealthy';
      storageError = err.message || String(err);
      await this.logHealthIncident('LocalStorage', 'Critical', {
        error: storageError,
      });
    }

    // 4. Verify Disk Capacity (Disk Full Alert)
    let diskStatus = 'Sufficient';
    let freeSpaceBytes = 10 * 1024 * 1024 * 1024; // 10 GB default
    try {
      const fsStats = (fs as any).statfsSync
        ? (fs as any).statfsSync('.')
        : null;
      if (fsStats) {
        freeSpaceBytes = fsStats.bfree * fsStats.bsize;
      }
    } catch (e) {}
    const freeSpaceGb = freeSpaceBytes / (1024 * 1024 * 1024);
    if (freeSpaceGb < 1.0) {
      diskStatus = 'Insufficient (Disk Full)';
      await this.logHealthIncident('DiskCapacity', 'Critical', {
        freeSpaceGb: parseFloat(freeSpaceGb.toFixed(2)),
        message: 'Available disk space is below the 1.0 GB threshold.',
      });
    }

    // 5. Verify Recent Backups (Backup Failure Alert)
    try {
      const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
      const failedBackups = await this.prisma.backupLog.findMany({
        where: {
          status: 'Failed',
          createdAt: { gte: oneMinuteAgo },
        },
      });

      if (failedBackups.length > 0) {
        await this.logHealthIncident('BackupEngine', 'Critical', {
          failedCount: failedBackups.length,
          message:
            'One or more scheduled/manual database backup runs failed recently.',
        });
      }
    } catch (err) {}

    // 6. Verify Integrations (Integration Failure Alert)
    try {
      const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
      const failedIntegrations =
        await this.prisma.integrationErrorQueue.findMany({
          where: {
            status: 'Pending_Review',
            timestamp: { gte: oneMinuteAgo },
          },
        });

      if (failedIntegrations.length > 0) {
        await this.logHealthIncident('IntegrationBroker', 'Warning', {
          failedCount: failedIntegrations.length,
          message:
            'New failed integration message segments detected in error queue.',
        });
      }
    } catch (err) {}

    this.logger.log(
      `Health sweep completed. DB: ${dbStatus}, Redis: ${redisStatus}, Storage: ${storageStatus}, Disk: ${diskStatus}`,
    );
  }

  private async logHealthIncident(
    serviceName: string,
    status: 'Warning' | 'Critical',
    details: Record<string, any>,
  ) {
    this.logger.warn(
      `Health incident detected on ${serviceName}: ${details.message || details.error || 'Unhealthy state'}`,
    );
    try {
      await this.prisma.systemHealthLog.create({
        data: {
          serviceName,
          status,
          details: {
            ...details,
            timestamp: new Date().toISOString(),
          },
        },
      });
    } catch (err: any) {
      this.logger.error(
        `Failed to log health incident to database: ${err.message}`,
      );
    }
  }
}
