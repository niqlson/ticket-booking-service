import { Injectable } from '@nestjs/common';
import type { Seat, SeatCatalog } from 'booking-core';
import { EventsService } from '../events/events.service.js';

/** booking-core's SeatCatalog, served by the events module (through its service only). */
@Injectable()
export class EventsSeatCatalog implements SeatCatalog {
  constructor(private readonly events: EventsService) {}

  listSeats(eventId: string): Promise<Seat[]> {
    return this.events.listSeats(eventId);
  }

  requireSeat(seatId: string): Promise<Seat> {
    return this.events.requireSeat(seatId);
  }
}
