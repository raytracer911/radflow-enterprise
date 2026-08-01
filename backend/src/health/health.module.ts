import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthMonitorService } from './health-monitor.service';
import { PrismaModule } from '../prisma/prisma.module';
import { BullModule } from '@nestjs/bullmq';

@Module({
  imports: [
    PrismaModule,
    BullModule.registerQueue({
      name: 'notification-queue',
    }),
  ],
  controllers: [HealthController],
  providers: [HealthMonitorService],
})
export class HealthModule {}

