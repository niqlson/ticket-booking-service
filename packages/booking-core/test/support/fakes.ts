import { AsyncLocalStorage } from 'node:async_hooks';
import {
  NotFoundError,
  UserRequiredError,
  type Clock,
  type Seat,
  type SeatCatalog,
  type UserContext,
} from '../../src/index.js';
import { EVENT_IDS, SEATS } from './fixture.js';

/** A catalog over the fixture; an event that is not in it is unknown. */
export class FixtureSeatCatalog implements SeatCatalog {
  listSeats(eventId: string): Promise<Seat[]> {
    if (!EVENT_IDS.includes(eventId)) return Promise.reject(new NotFoundError('Event'));
    return Promise.resolve(SEATS.filter((s) => s.eventId === eventId).map((s) => ({ ...s })));
  }

  requireSeat(seatId: string): Promise<Seat> {
    const seat = SEATS.find((s) => s.id === seatId);
    return seat ? Promise.resolve({ ...seat }) : Promise.reject(new NotFoundError('Seat'));
  }
}

/** A clock the test moves by hand. */
export class FakeClock implements Clock {
  private current = new Date('2027-01-01T10:00:00.000Z');

  now(): Date {
    return new Date(this.current);
  }

  advanceSeconds(seconds: number): void {
    this.current = new Date(this.current.getTime() + seconds * 1000);
  }
}

/** The caller of the current `runAs`, kept per async call chain like a request would be. */
export class TestUser implements UserContext {
  private readonly storage = new AsyncLocalStorage<{ userId: string | undefined }>();

  /** Runs `fn` as `userId`, or as a request with no user when it is undefined. */
  runAs<T>(userId: string | undefined, fn: () => T): T {
    return this.storage.run({ userId }, fn);
  }

  requireUserId(): string {
    const userId = this.storage.getStore()?.userId;
    if (userId === undefined) throw new UserRequiredError();
    return userId;
  }
}
