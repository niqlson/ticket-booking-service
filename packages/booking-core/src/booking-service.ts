import {
  HoldExpiredError,
  InvalidStateError,
  NotFoundError,
  NotOwnerError,
  SeatTakenError,
} from './errors.js';
import type { BookingLogger, BookingStore, Clock, SeatCatalog, UserContext } from './ports.js';
import type { Booking, Seat, SeatAvailability } from './types.js';

/**
 * Labels like A1, A2, A10 sort by row, then by number. One collator for every comparison:
 * `localeCompare(b, 'en', options)` builds a new one each time, and with 1,000 seats that was half
 * of the CPU time of the seat map (docs/lab-5/perf-report.md).
 */
const labelCollator = new Intl.Collator('en', { numeric: true });
const byLabel = (a: Seat, b: Seat): number => labelCollator.compare(a.label, b.label);

/** Everything the rules depend on, handed in from outside. */
export interface BookingServiceDeps {
  catalog: SeatCatalog;
  store: BookingStore;
  user: UserContext;
  clock: Clock;
  logger: BookingLogger;
  /** How long a hold lasts, in milliseconds. */
  holdTtlMs: number;
}

/** The booking rules F1-F5 over the ports; knows no framework, database or transport. */
export class BookingService {
  private readonly catalog: SeatCatalog;
  private readonly store: BookingStore;
  private readonly user: UserContext;
  private readonly clock: Clock;
  private readonly logger: BookingLogger;
  private readonly holdTtlMs: number;

  constructor(deps: BookingServiceDeps) {
    this.catalog = deps.catalog;
    this.store = deps.store;
    this.user = deps.user;
    this.clock = deps.clock;
    this.logger = deps.logger;
    this.holdTtlMs = deps.holdTtlMs;
  }

  /** F1: the seats of an event in row and number order, and whether each is free. */
  async seatMap(eventId: string): Promise<SeatAvailability[]> {
    const seats = [...(await this.catalog.listSeats(eventId))].sort(byLabel);
    const active = await this.store.findActiveBySeatIds(
      seats.map((s) => s.id),
      this.clock.now(),
    );
    const taken = new Set(active.map((b) => b.seatId));
    return seats.map((s) => ({ id: s.id, label: s.label, available: !taken.has(s.id) }));
  }

  /** F2: hold a seat for the caller. Repeating it on the caller's own hold returns that hold. */
  async hold(seatId: string): Promise<{ booking: Booking; created: boolean }> {
    const userId = this.user.requireUserId();
    await this.catalog.requireSeat(seatId);
    const now = this.clock.now();
    const outcome = await this.store.hold({
      seatId,
      userId,
      now,
      expiresAt: new Date(now.getTime() + this.holdTtlMs),
    });
    if (outcome.kind === 'created') {
      this.logger.log({ msg: 'seat held', seatId, bookingId: outcome.booking.id });
      return { booking: outcome.booking, created: true };
    }
    if (outcome.booking.userId === userId && outcome.booking.status === 'HELD') {
      this.logger.log({
        msg: 'seat already held by the caller',
        seatId,
        bookingId: outcome.booking.id,
      });
      return { booking: outcome.booking, created: false };
    }
    throw new SeatTakenError();
  }

  /** Reads one of the caller's bookings. */
  get(id: string): Promise<Booking> {
    return this.loadOwn(id);
  }

  /** F3: HELD -> CONFIRMED. Repeating it on a CONFIRMED booking returns it unchanged. */
  async confirm(id: string): Promise<Booking> {
    const booking = await this.loadOwn(id);
    if (booking.status === 'HELD') {
      const confirmed = await this.store.confirm(id, this.clock.now());
      if (confirmed !== null) {
        this.logger.log({ msg: 'booking confirmed', bookingId: id });
        return confirmed;
      }
      return this.confirmOutcome(await this.loadOwn(id)); // lost a race with expiry or cancel
    }
    return this.confirmOutcome(booking);
  }

  /** F4: HELD or CONFIRMED -> CANCELLED. Repeating it on a CANCELLED booking returns it unchanged. */
  async cancel(id: string): Promise<Booking> {
    const booking = await this.loadOwn(id);
    if (booking.status === 'HELD' || booking.status === 'CONFIRMED') {
      const cancelled = await this.store.cancel(id, this.clock.now());
      if (cancelled !== null) {
        this.logger.log({ msg: 'booking cancelled', bookingId: id });
        return cancelled;
      }
      return this.cancelOutcome(await this.loadOwn(id));
    }
    return this.cancelOutcome(booking);
  }

  private confirmOutcome(booking: Booking): Booking {
    if (booking.status === 'CONFIRMED') return booking;
    if (booking.status === 'EXPIRED') throw new HoldExpiredError();
    throw new InvalidStateError(`A ${booking.status} booking cannot be confirmed`);
  }

  private cancelOutcome(booking: Booking): Booking {
    if (booking.status === 'CANCELLED') return booking;
    throw new InvalidStateError(`A ${booking.status} booking cannot be cancelled`);
  }

  /** 404 if missing, 403 if it is someone else's; a HELD booking past its time becomes EXPIRED (F5). */
  private async loadOwn(id: string): Promise<Booking> {
    const userId = this.user.requireUserId();
    const booking = await this.store.findById(id);
    if (booking === null) throw new NotFoundError('Booking');
    if (booking.userId !== userId) throw new NotOwnerError();
    const now = this.clock.now();
    if (booking.status === 'HELD' && booking.expiresAt <= now) {
      this.logger.log({ msg: 'hold expired', bookingId: id });
      return (await this.store.expire(id, now)) ?? (await this.store.findById(id)) ?? booking;
    }
    return booking;
  }
}
