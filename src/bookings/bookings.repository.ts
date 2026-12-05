import type { Booking, HoldInput, HoldOutcome } from './bookings.types.js';

/**
 * Storage for bookings. A booking is active when it is CONFIRMED, or HELD with `expiresAt` in the
 * future. Every method that changes a row does so conditionally and returns null when the
 * condition did not hold, so two racing callers cannot both win.
 */
export abstract class BookingsRepository {
  /**
   * Atomic: set this seat's expired HELD rows to EXPIRED, then return the seat's active booking
   * if there is one, otherwise insert a HELD booking.
   */
  abstract hold(input: HoldInput): Promise<HoldOutcome>;

  abstract findById(id: string): Promise<Booking | null>;

  /** The active bookings among these seats, fetched in one query. */
  abstract findActiveBySeatIds(seatIds: string[], now: Date): Promise<Booking[]>;

  /** HELD and not yet expired -> CONFIRMED. */
  abstract confirm(id: string, now: Date): Promise<Booking | null>;

  /** CONFIRMED, or HELD and not yet expired -> CANCELLED. */
  abstract cancel(id: string, now: Date): Promise<Booking | null>;

  /** HELD and past `expiresAt` -> EXPIRED. */
  abstract expire(id: string, now: Date): Promise<Booking | null>;
}
