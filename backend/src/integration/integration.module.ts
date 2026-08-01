import { Module, forwardRef } from '@nestjs/common';
import { IntegrationsController } from './integrations.controller';
import { IntegrationService } from './integration.service';
import { Hl7IntegrationService } from './hl7-integration.service';
import { ConfigModule } from '../config/config.module';
import { RouterModule } from '../router/router.module';

@Module({
  imports: [
    ConfigModule,
    forwardRef(() => RouterModule),
  ],
  controllers: [IntegrationsController],
  providers: [IntegrationService, Hl7IntegrationService],
  exports: [IntegrationService, Hl7IntegrationService],
})
export class IntegrationModule {}
