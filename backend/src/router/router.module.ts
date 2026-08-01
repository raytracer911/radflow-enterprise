import { Module, forwardRef } from '@nestjs/common';
import { RouterController } from './router.controller';
import { RouterService } from './router.service';
import { NotificationModule } from '../notification/notification.module';
import { WorkflowModule } from '../workflow/workflow.module';

@Module({
  imports: [forwardRef(() => NotificationModule), WorkflowModule],
  controllers: [RouterController],
  providers: [RouterService],
  exports: [RouterService],
})
export class RouterModule {}

