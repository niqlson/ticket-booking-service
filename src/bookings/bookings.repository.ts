import type { BookingStore, Booking, HoldInput, HoldOutcome } from 'booking-core';

/**
 * The app's storage of bookings, as a class so Nest can use it as a token. The contract is
 * `BookingStore` of booking-core: it states what each method must do, and the contract suite
 * (test/helpers/bookings-repository.contract.ts) holds the Prisma and the in-memory ones to it.
 */
export abstract class BookingsRepository implements BookingStore {
  abstract hold(input: HoldInput): Promise<HoldOutcome>;
  abstract findById(id: string): Promise<Booking | null>;
  abstract findActiveBySeatIds(seatIds: string[], now: Date): Promise<Booking[]>;
  abstract confirm(id: string, now: Date): Promise<Booking | null>;
  abstract cancel(id: string, now: Date): Promise<Booking | null>;
  abstract expire(id: string, now: Date): Promise<Booking | null>;
}
