import { Module } from '@nestjs/common';
import { QualificationsController } from './qualification.controller';
import { QualificationService } from './qualification.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [QualificationsController],
  providers: [QualificationService],
  exports: [QualificationService],
})
export class QualificationModule {}
