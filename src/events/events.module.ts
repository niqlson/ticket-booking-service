import { Module } from '@nestjs/common';
import { ContextModule } from '../infra/context/context.module.js';
import { PrismaModule } from '../infra/prisma/prisma.module.js';
import { EventsController } from './events.controller.js';
import { EventsRepository } from './events.repository.js';
import { EventsService } from './events.service.js';
import { PrismaEventsRepository } from './prisma-events.repository.js';

@Module({
  imports: [ContextModule, PrismaModule],
  controllers: [EventsController],
  providers: [EventsService, { provide: EventsRepository, useClass: PrismaEventsRepository }],
  exports: [EventsService],
})
export class EventsModule {}
