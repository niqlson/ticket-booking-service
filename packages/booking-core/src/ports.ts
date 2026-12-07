import type { Booking, HoldInput, HoldOutcome, Seat } from './types.js';

/**
 * Storage for bookings. A booking is active when it is CONFIRMED, or HELD with `expiresAt` in the
 * future. Every method that changes a row does so conditionally and returns null when the
 * condition did not hold, so two racing callers cannot both win.
 */
export interface BookingStore {
  /**
   * Atomic: set this seat's expired HELD rows to EXPIRED, then return the seat's active booking
   * if there is one, otherwise insert a HELD booking. How it is made atomic (a row lock, a
   * transaction, a unique index) is the store's business; the rules never see it.
   */
  hold(input: HoldInput): Promise<HoldOutcome>;

  findById(id: string): Promise<Booking | null>;

  /** The active bookings among these seats, fetched in one query. */
  findActiveBySeatIds(seatIds: string[], now: Date): Promise<Booking[]>;

  /** HELD and not yet expired -> CONFIRMED. */
  confirm(id: string, now: Date): Promise<Booking | null>;

  /** CONFIRMED, or HELD and not yet expired -> CANCELLED. */
  cancel(id: string, now: Date): Promise<Booking | null>;

  /** HELD and past `expiresAt` -> EXPIRED. */
  expire(id: string, now: Date): Promise<Booking | null>;
}

/** Where the seats come from (the events side of the system). */
export interface SeatCatalog {
  /**
   * The seats of an event, in any order (the seat map puts them in row and number order); throws
   * `NotFoundError` if the event is unknown.
   */
  listSeats(eventId: string): Promise<Seat[]>;

  /** One seat; throws `NotFoundError` if it does not exist. */
  requireSeat(seatId: string): Promise<Seat>;
}

/** The current time, so tests can move it. */
export interface Clock {
  now(): Date;
}

/** Who is asking. */
export interface UserContext {
  /** The caller's id; throws `UserRequiredError` if the request has none. */
  requireUserId(): string;
}

/** One structured log entry: a message and the fields that go with it. */
export type LogEntry = { msg: string } & Record<string, unknown>;

export interface BookingLogger {
  log(entry: LogEntry): void;
}
