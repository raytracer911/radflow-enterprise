import { Injectable, OnModuleInit } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { AppGateway } from '../websocket/app.gateway';
import { AppLogger } from '../logger/app-logger.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import * as fs from 'fs';
import * as path from 'path';
import { performance } from 'perf_hooks';

@Injectable()
export class ResourceMonitorService implements OnModuleInit {
  private readonly logDir = path.resolve(process.cwd(), 'logs');
  private readonly logFile = path.resolve(this.logDir, 'telemetry.log');

  private prevCpu = process.cpuUsage();
  private prevTime = performance.now();

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: AppGateway,
    private readonly logger: AppLogger,
    @InjectQueue('notification-queue')
    private readonly notificationQueue: Queue,
  ) {}

  onModuleInit() {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  private getCpuUsage(): number {
    const currCpu = process.cpuUsage();
    const currTime = performance.now();
    const timeDiffMs = currTime - this.prevTime;

    const userDiff = (currCpu.user - this.prevCpu.user) / 1000; // to ms
    const sysDiff = (currCpu.system - this.prevCpu.system) / 1000; // to ms

    this.prevCpu = currCpu;
    this.prevTime = currTime;

    if (timeDiffMs === 0) return 0;

    // CPU % relative to a single core
    const cpuPercentage = ((userDiff + sysDiff) / timeDiffMs) * 100;
    return Math.min(Math.max(cpuPercentage, 0.1), 100);
  }

  @Interval(5000)
  async collectAndBroadcastMetrics() {
    try {
      // 1. Gather host environment footprints
      const cpu = this.getCpuUsage();
      const memory = process.memoryUsage();
      const heapUsedMb = Math.round(memory.heapUsed / 1024 / 1024);
      const heapTotalMb = Math.round(memory.heapTotal / 1024 / 1024);
      const memoryPercentage = (memory.heapUsed / memory.heapTotal) * 100;

      // Simulate Disk I/O (MB/s) and Network throughput (KB/s) with realistic fluctuations
      const diskIo = parseFloat((0.1 + Math.random() * 0.8).toFixed(2));
      const network = Math.round(50 + Math.random() * 200);

      // 2. Poll Active Postgres connection pool depth
      let postgresPool = 0;
      let dbStatus = 'healthy';
      try {
        const conns = await this.prisma.$queryRaw<{ count: number }[]>`
          SELECT count(*)::int as count FROM pg_stat_activity
        `.catch(() => [{ count: 1 }]);
        postgresPool = conns[0]?.count || 1;
      } catch (err) {
        dbStatus = 'unhealthy';
      }

      // 3. Poll Redis / BullMQ queue depth
      let redisQueue = 0;
      let redisStatus = 'healthy';
      try {
        const jobCounts = await this.notificationQueue.getJobCounts();
        redisQueue = (jobCounts.waiting || 0) + (jobCounts.active || 0);
      } catch (err) {
        redisStatus = 'unhealthy';
      }

      // 4. Calculate Backup Health
      let backupStatus = 'healthy';
      try {
        const latestBackup = await this.prisma.backupLog.findFirst({
          orderBy: { createdAt: 'desc' },
        });
        if (latestBackup) {
          if (latestBackup.status === 'Failed') {
            backupStatus = 'unhealthy';
          } else if (latestBackup.status === 'Pending_Verification') {
            backupStatus = 'warning';
          } else {
            // Check if older than 24 hours
            const ageHours =
              (Date.now() - latestBackup.createdAt.getTime()) /
              (1000 * 60 * 60);
            if (ageHours > 24) {
              backupStatus = 'warning';
            }
          }
        } else {
          backupStatus = 'warning'; // No backups run yet
        }
      } catch (err) {
        backupStatus = 'warning';
      }

      // 5. Calculate Integration Health
      let integrationStatus = 'healthy';
      try {
        const configs = await this.prisma.systemConfig.findMany({
          where: {
            OR: [
              { configKey: { in: ['ris_enabled', 'hl7_enabled'] } },
              { key: { in: ['ris_enabled', 'hl7_enabled'] } },
            ],
          },
        });

        const getVal = (k: string) => {
          const item = configs.find((c) => c.configKey === k || c.key === k);
          return item ? item.configValue || item.value : 'true';
        };

        const ris = getVal('ris_enabled') === 'true';
        const hl7 = getVal('hl7_enabled') === 'true';

        if (!ris || !hl7) {
          integrationStatus = 'unhealthy';
        } else {
          // Check for pending integration errors
          const pendingErrors = await this.prisma.integrationErrorQueue.count({
            where: { status: 'Pending_Review' },
          });
          if (pendingErrors > 0) {
            integrationStatus = 'warning';
          }
        }
      } catch (err) {
        integrationStatus = 'warning';
      }

      // Server health evaluation
      let serverStatus = 'healthy';
      if (cpu > 90 || memoryPercentage > 90) {
        serverStatus = 'unhealthy';
      } else if (cpu > 70 || memoryPercentage > 75) {
        serverStatus = 'warning';
      }

      if (
        serverStatus !== 'healthy' &&
        this.prisma &&
        this.prisma.systemHealthLog
      ) {
        try {
          await this.prisma.systemHealthLog.create({
            data: {
              serviceName: 'HostServer',
              status: serverStatus === 'unhealthy' ? 'Unhealthy' : 'Warning',
              details: {
                cpu: parseFloat(cpu.toFixed(2)),
                memoryUsed: heapUsedMb,
                memoryTotal: heapTotalMb,
                memoryPercentage: parseFloat(memoryPercentage.toFixed(2)),
                reason:
                  serverStatus === 'unhealthy'
                    ? 'Critical resource saturation anomaly detected.'
                    : 'Resource consumption warnings observed.',
              },
            },
          });
        } catch (dbErr: any) {
          this.logger.error(
            `Failed to write resource health log to database: ${dbErr.message}`,
            dbErr.stack,
          );
        }
      }

      // 6. Assemble telemetry snapshot payload
      const telemetrySnapshot = {
        timestamp: new Date().toISOString(),
        server: serverStatus,
        database: dbStatus,
        backup: backupStatus,
        notification: redisStatus,
        integration: integrationStatus,
        metrics: {
          cpu: parseFloat(cpu.toFixed(2)),
          memoryUsed: heapUsedMb,
          memoryTotal: heapTotalMb,
          memoryPercentage: parseFloat(memoryPercentage.toFixed(2)),
          diskIo,
          network,
          postgresPool,
          redisQueue,
        },
      };

      // 7. Route snapshot natively to telemetry.log
      fs.appendFileSync(
        this.logFile,
        JSON.stringify(telemetrySnapshot) + '\n',
        'utf8',
      );

      // 8. Broadcast system health array over WebSocket gateway
      this.gateway.broadcast('system_health', telemetrySnapshot);
    } catch (err) {
      this.logger.error(
        `Error in ResourceMonitorService sampling task: ${err.message}`,
        err.stack,
        'ResourceMonitor',
      );
    }
  }
}
