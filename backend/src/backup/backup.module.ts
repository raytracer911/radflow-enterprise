import { Module } from '@nestjs/common';
import { BackupService } from './backup.service';
import { BackupController } from './backup.controller';
import { DrSimulatorService } from './dr-simulator.service';
import { DrSimulatorController } from './dr-simulator.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [BackupController, DrSimulatorController],
  providers: [BackupService, DrSimulatorService],
  exports: [BackupService, DrSimulatorService],
})
export class BackupModule {}

