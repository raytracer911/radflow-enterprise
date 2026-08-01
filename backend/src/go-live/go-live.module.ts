import { Module } from '@nestjs/common';
import { GoLiveController } from './go-live.controller';
import { GoLiveService } from './go-live.service';
import { HypercareMonitoringService } from './hypercare-monitoring.service';
import { PrismaModule } from '../prisma/prisma.module';
import { BackupModule } from '../backup/backup.module';
import { RouterModule } from '../router/router.module';
import { ConfigModule } from '../config/config.module';
import { LoggerModule } from '../logger/logger.module';

@Module({
  imports: [
    PrismaModule,
    BackupModule,
    RouterModule,
    ConfigModule,
    LoggerModule,
  ],
  controllers: [GoLiveController],
  providers: [GoLiveService, HypercareMonitoringService],
  exports: [GoLiveService, HypercareMonitoringService],
})
export class GoLiveModule {}
