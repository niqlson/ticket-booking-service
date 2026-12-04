import { Injectable } from '@nestjs/common';
import { NotFoundError } from '../common/errors/domain.errors.js';
import { EventsRepository } from './events.repository.js';
import type { Event, Seat } from './events.types.js';

@Injectable()
export class EventsService {
  constructor(private readonly events: EventsRepository) {}

  list(): Promise<Event[]> {
    return this.events.list();
  }

  /** The seats of an event; 404 if the event does not exist. */
  async listSeats(eventId: string): Promise<Seat[]> {
    if ((await this.events.findById(eventId)) === null) throw new NotFoundError('Event');
    return this.events.listSeats(eventId);
  }

  async requireSeat(seatId: string): Promise<Seat> {
    const seat = await this.events.findSeat(seatId);
    if (seat === null) throw new NotFoundError('Seat');
    return seat;
  }
}
