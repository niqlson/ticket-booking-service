export type BookingStatus = 'HELD' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';

export interface Booking {
  id: string;
  seatId: string;
  userId: string;
  status: BookingStatus;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

/** A seat of an event, as the booking rules need it. */
export interface Seat {
  id: string;
  eventId: string;
  label: string;
}

/** One row of the seat map. */
export interface SeatAvailability {
  id: string;
  label: string;
  available: boolean;
}

export interface HoldInput {
  seatId: string;
  userId: string;
  now: Date;
  expiresAt: Date;
}

/** `created`: a new HELD booking. `occupied`: the seat already has this active booking. */
export type HoldOutcome =
  { kind: 'created'; booking: Booking } | { kind: 'occupied'; booking: Booking };
