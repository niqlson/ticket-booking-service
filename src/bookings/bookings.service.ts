import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  HoldExpiredError,
  InvalidStateError,
  NotFoundError,
  NotOwnerError,
  SeatTakenError,
} from '../common/errors/domain.errors.js';
import { EventsService } from '../events/events.service.js';
import { Clock } from '../infra/clock/clock.js';
import { RequestContext } from '../infra/context/request-context.js';
import { HOLD_TTL_MS } from './bookings.config.js';
import { BookingsRepository } from './bookings.repository.js';
import type { Booking, SeatAvailability } from './bookings.types.js';

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    private readonly events: EventsService,
    private readonly bookings: BookingsRepository,
    private readonly context: RequestContext,
    private readonly clock: Clock,
    @Inject(HOLD_TTL_MS) private readonly holdTtlMs: number,
  ) {}

  /** F1: the seats of an event and whether each is free. */
  async seatMap(eventId: string): Promise<SeatAvailability[]> {
    const seats = await this.events.listSeats(eventId);
    const active = await this.bookings.findActiveBySeatIds(
      seats.map((s) => s.id),
      this.clock.now(),
    );
    const taken = new Set(active.map((b) => b.seatId));
    return seats.map((s) => ({ id: s.id, label: s.label, available: !taken.has(s.id) }));
  }

  /** F2: hold a seat for the caller. Repeating it on the caller's own hold returns that hold. */
  async hold(seatId: string): Promise<{ booking: Booking; created: boolean }> {
    const userId = this.context.requireUserId();
    await this.events.requireSeat(seatId);
    const now = this.clock.now();
    const outcome = await this.bookings.hold({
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
      const confirmed = await this.bookings.confirm(id, this.clock.now());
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
      const cancelled = await this.bookings.cancel(id, this.clock.now());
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
    const userId = this.context.requireUserId();
    const booking = await this.bookings.findById(id);
    if (booking === null) throw new NotFoundError('Booking');
    if (booking.userId !== userId) throw new NotOwnerError();
    const now = this.clock.now();
    if (booking.status === 'HELD' && booking.expiresAt <= now) {
      this.logger.log({ msg: 'hold expired', bookingId: id });
      return (await this.bookings.expire(id, now)) ?? (await this.bookings.findById(id)) ?? booking;
    }
    return booking;
  }
}
