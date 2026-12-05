import { Controller, Get, UseGuards } from '@nestjs/common';
import { UserRequiredGuard } from '../infra/context/user-required.guard.js';
import { EventsService } from './events.service.js';
import type { Event } from './events.types.js';

@Controller('events')
@UseGuards(UserRequiredGuard)
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  list(): Promise<Event[]> {
    return this.events.list();
  }
}
