import { Injectable } from '@nestjs/common';
import { FIXTURE_EVENTS, FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';
import { EventsRepository } from '../../src/events/events.repository.js';
import type { Event, Seat } from '../../src/events/events.types.js';

/** Test fake: the events repository over the static fixture, with no database. */
@Injectable()
export class InMemoryEventsRepository extends EventsRepository {
  list(): Promise<Event[]> {
    return Promise.resolve(FIXTURE_EVENTS.map((event) => ({ ...event })));
  }

  findById(id: string): Promise<Event | null> {
    const event = FIXTURE_EVENTS.find((e) => e.id === id);
    return Promise.resolve(event ? { ...event } : null);
  }

  listSeats(eventId: string): Promise<Seat[]> {
    return Promise.resolve(
      FIXTURE_SEATS.filter((s) => s.eventId === eventId).map((s) => ({ ...s })),
    );
  }

  findSeat(seatId: string): Promise<Seat | null> {
    const seat = FIXTURE_SEATS.find((s) => s.id === seatId);
    return Promise.resolve(seat ? { ...seat } : null);
  }
}
