import { Module } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { AnalyticsController } from './analytics.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { KpiEngineService } from './kpi-engine.service';
import { ExportService } from './export.service';
import { ExportController } from './export.controller';
import { ResourceMonitorService } from './resource-monitor.service';
import { BullModule } from '@nestjs/bullmq';

@Module({
  imports: [
    PrismaModule,
    BullModule.registerQueue({
      name: 'notification-queue',
    }),
  ],
  controllers: [AnalyticsController, ExportController],
  providers: [
    AnalyticsService,
    KpiEngineService,
    ExportService,
    ResourceMonitorService,
  ],
  exports: [
    AnalyticsService,
    KpiEngineService,
    ExportService,
    ResourceMonitorService,
  ],
})
export class AnalyticsModule {}
