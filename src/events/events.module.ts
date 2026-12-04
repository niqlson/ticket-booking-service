import { Module } from '@nestjs/common';
import { ContextModule } from '../infra/context/context.module.js';
import { EventsController } from './events.controller.js';
import { EventsRepository } from './events.repository.js';
import { EventsService } from './events.service.js';
import { InMemoryEventsRepository } from './in-memory-events.repository.js';

@Module({
  imports: [ContextModule],
  controllers: [EventsController],
  providers: [EventsService, { provide: EventsRepository, useClass: InMemoryEventsRepository }],
  exports: [EventsService],
})
export class EventsModule {}
