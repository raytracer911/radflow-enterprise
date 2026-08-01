import { Module } from '@nestjs/common';
import { TheatreController } from './theatre.controller';
import { TheatreService } from './theatre.service';
import { IntegrationModule } from '../integration/integration.module';

@Module({
  imports: [IntegrationModule],
  controllers: [TheatreController],
  providers: [TheatreService],
  exports: [TheatreService],
})
export class TheatreModule {}
