import { Module, forwardRef } from '@nestjs/common';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';
import { PrismaModule } from '../prisma/prisma.module';
import { RouterModule } from '../router/router.module';
import { NotificationModule } from '../notification/notification.module';
import { WorkflowModule } from '../workflow/workflow.module';
@Module({
  imports: [
    PrismaModule,
    forwardRef(() => RouterModule),
    forwardRef(() => NotificationModule),
    WorkflowModule,
  ],
  controllers: [AssignmentsController],
  providers: [AssignmentsService],
  exports: [AssignmentsService],
})
export class AssignmentsModule {}
