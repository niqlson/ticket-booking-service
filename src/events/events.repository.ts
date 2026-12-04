import type { Event, Seat } from './events.types.js';

/** Read access to events and their seats. The prototype and the database each implement it. */
export abstract class EventsRepository {
  abstract list(): Promise<Event[]>;
  abstract findById(id: string): Promise<Event | null>;
  abstract listSeats(eventId: string): Promise<Seat[]>;
  abstract findSeat(seatId: string): Promise<Seat | null>;
}
