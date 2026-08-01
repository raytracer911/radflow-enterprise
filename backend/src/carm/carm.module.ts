import { Module } from '@nestjs/common';
import { CArmController } from './carm.controller';
import { CArmService } from './carm.service';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [PrismaModule, NotificationModule],
  controllers: [CArmController],
  providers: [CArmService],
  exports: [CArmService],
})
export class CArmModule {}
