import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';

@Module({
  imports: [EventsModule],
  controllers: [AiController],
  providers: [AiService],
  exports: [AiService],
})
export class AiModule {}
