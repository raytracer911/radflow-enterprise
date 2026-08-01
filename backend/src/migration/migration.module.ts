import { Module } from '@nestjs/common';
import { MigrationController } from './migration.controller';
import { MigrationService } from './migration.service';
import { PreUpgradeValidatorService } from './pre-upgrade-validator.service';
import { LoggerModule } from '../logger/logger.module';
import { AuditModule } from '../audit/audit.module';
import { BackupModule } from '../backup/backup.module';

@Module({
  imports: [LoggerModule, AuditModule, BackupModule],
  controllers: [MigrationController],
  providers: [MigrationService, PreUpgradeValidatorService],
  exports: [MigrationService, PreUpgradeValidatorService],
})
export class MigrationModule {}
