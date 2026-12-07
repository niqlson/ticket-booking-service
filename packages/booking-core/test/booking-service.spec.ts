import {
  BookingService,
  HoldExpiredError,
  InvalidStateError,
  NotFoundError,
  NotOwnerError,
  SeatTakenError,
  UserRequiredError,
  type Booking,
} from '../src/index.js';
import { FakeClock, FixtureSeatCatalog, TestUser } from './support/fakes.js';
import { EVENT_IDS, SEATS } from './support/fixture.js';
import { InMemoryBookingStore } from './support/in-memory-store.js';

// Unit level: the booking rules alone, over in-memory ports and a fake clock. No Nest container,
// no HTTP, no database. Racing stores are small subclasses of the in-memory one.

const TTL_SECONDS = 300;
const EVENT_ID = EVENT_IDS[0];
const SEAT = SEATS[0];
const OTHER_SEAT = SEATS[1];

/** A repository that can lose a race: the hook runs first, then the real method. */
class RacingRepository extends InMemoryBookingStore {
  beforeConfirm?: () => void;
  beforeCancel?: () => void;
  beforeExpire?: () => void;
  /** How often the service tried to write, whatever the outcome. */
  calls = { confirm: 0, cancel: 0, expire: 0 };
  confirmResult: 'real' | 'null' = 'real';
  cancelResult: 'real' | 'null' = 'real';
  expireResult: 'real' | 'null' = 'real';
  findByIdAfterNullExpire: 'real' | 'null' = 'real';
  private expireWasNull = false;

  override async confirm(id: string, now: Date): Promise<Booking | null> {
    this.calls.confirm++;
    this.beforeConfirm?.();
    return this.confirmResult === 'null' ? null : super.confirm(id, now);
  }

  override async cancel(id: string, now: Date): Promise<Booking | null> {
    this.calls.cancel++;
    this.beforeCancel?.();
    return this.cancelResult === 'null' ? null : super.cancel(id, now);
  }

  override async expire(id: string, now: Date): Promise<Booking | null> {
    this.calls.expire++;
    this.beforeExpire?.();
    if (this.expireResult === 'null') {
      this.expireWasNull = true;
      return null;
    }
    return super.expire(id, now);
  }

  /** The real confirm and cancel, for a hook that plays the competing caller. */
  realConfirm(id: string, now: Date): Promise<Booking | null> {
    return super.confirm(id, now);
  }

  realCancel(id: string, now: Date): Promise<Booking | null> {
    return super.cancel(id, now);
  }

  realExpire(id: string, now: Date): Promise<Booking | null> {
    return super.expire(id, now);
  }

  override async findById(id: string): Promise<Booking | null> {
    if (this.expireWasNull && this.findByIdAfterNullExpire === 'null') return null;
    return super.findById(id);
  }
}

describe('BookingService', () => {
  let clock: FakeClock;
  let repository: RacingRepository;
  let service: BookingService;
  const user = new TestUser();

  // The rules log through a port; a test reads the entries back.
  const logged: Record<string, unknown>[] = [];
  const logger = {
    log: (entry: Record<string, unknown>): void => {
      logged.push(entry);
    },
  };

  beforeEach(() => {
    logged.length = 0;
    clock = new FakeClock();
    repository = new RacingRepository();
    service = new BookingService({
      catalog: new FixtureSeatCatalog(),
      store: repository,
      user,
      clock,
      logger,
      holdTtlMs: TTL_SECONDS * 1000,
    });
  });

  /** Runs `fn` as the request of `userId`, or of a request with no X-User-Id when it is undefined. */
  function as<T>(userId: string | undefined, fn: () => Promise<T>): Promise<T> {
    return user.runAs(userId, fn);
  }

  async function hold(userId: string, seatId = SEAT.id): Promise<Booking> {
    return (await as(userId, () => service.hold(seatId))).booking;
  }

  describe('seatMap (F1)', () => {
    it('lists every seat of the event as available when nothing is booked', async () => {
      const seats = await as('alice', () => service.seatMap(EVENT_ID));

      const expected = SEATS.filter((s) => s.eventId === EVENT_ID);
      expect(seats).toHaveLength(expected.length);
      expect(seats[0]).toEqual({ id: expected[0].id, label: expected[0].label, available: true });
      expect(seats.every((s) => s.available)).toBe(true);
    });

    it('puts the seats in row and number order, whatever order the catalog returns them', async () => {
      const reversed = new BookingService({
        catalog: {
          listSeats: async (eventId) =>
            (await new FixtureSeatCatalog().listSeats(eventId)).reverse(),
          requireSeat: (seatId) => new FixtureSeatCatalog().requireSeat(seatId),
        },
        store: repository,
        user,
        clock,
        logger,
        holdTtlMs: TTL_SECONDS * 1000,
      });

      const seats = await as('alice', () => reversed.seatMap(EVENT_ID));

      expect(seats.map((s) => s.label)).toEqual(
        SEATS.filter((s) => s.eventId === EVENT_ID).map((s) => s.label),
      );
      expect(seats.slice(8, 11).map((s) => s.label)).toEqual(['A9', 'A10', 'B1']);
    });

    it('marks a held seat and a confirmed seat as taken, and only those', async () => {
      const held = await hold('alice', SEAT.id);
      const confirmed = await hold('bob', OTHER_SEAT.id);
      await as('bob', () => service.confirm(confirmed.id));

      const seats = await as('carol', () => service.seatMap(EVENT_ID));

      const byId = new Map(seats.map((s) => [s.id, s.available]));
      expect(byId.get(held.seatId)).toBe(false);
      expect(byId.get(confirmed.seatId)).toBe(false);
      expect(seats.filter((s) => s.available)).toHaveLength(seats.length - 2);
    });

    it('frees a seat when its hold has expired (F5) or was cancelled (F4)', async () => {
      const expiring = await hold('alice', SEAT.id);
      const cancelled = await hold('bob', OTHER_SEAT.id);
      await as('bob', () => service.cancel(cancelled.id));
      clock.advanceSeconds(TTL_SECONDS);

      const seats = await as('carol', () => service.seatMap(EVENT_ID));

      expect(seats.find((s) => s.id === expiring.seatId)?.available).toBe(true);
      expect(seats.find((s) => s.id === cancelled.seatId)?.available).toBe(true);
    });

    it('fails with NotFound for an unknown event', async () => {
      await expect(
        as('alice', () => service.seatMap('00000000-0000-4000-8000-00000000dead')),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('hold (F2)', () => {
    it('creates a HELD booking that expires after the hold duration', async () => {
      const result = await as('alice', () => service.hold(SEAT.id));

      expect(result.created).toBe(true);
      expect(result.booking).toMatchObject({
        seatId: SEAT.id,
        userId: 'alice',
        status: 'HELD',
        expiresAt: new Date(clock.now().getTime() + TTL_SECONDS * 1000),
      });
    });

    it('returns the caller’s own active hold again instead of a new one', async () => {
      const first = await as('alice', () => service.hold(SEAT.id));

      const second = await as('alice', () => service.hold(SEAT.id));

      expect(second.created).toBe(false);
      expect(second.booking).toEqual(first.booking);
    });

    it('rejects a seat held by someone else with SeatTaken', async () => {
      await hold('alice');

      await expect(as('bob', () => service.hold(SEAT.id))).rejects.toBeInstanceOf(SeatTakenError);
    });

    it('rejects a seat the caller already confirmed with SeatTaken, not as a repeat', async () => {
      const booking = await hold('alice');
      await as('alice', () => service.confirm(booking.id));

      await expect(as('alice', () => service.hold(SEAT.id))).rejects.toBeInstanceOf(SeatTakenError);
    });

    it('gives the seat to someone else after the hold expired, and the old row ends EXPIRED', async () => {
      const old = await hold('alice');
      clock.advanceSeconds(TTL_SECONDS);

      const next = await as('bob', () => service.hold(SEAT.id));

      expect(next.created).toBe(true);
      expect(next.booking.userId).toBe('bob');
      expect((await repository.findById(old.id))?.status).toBe('EXPIRED');
    });

    it('gives the seat to someone else after the hold was cancelled', async () => {
      const old = await hold('alice');
      await as('alice', () => service.cancel(old.id));

      const next = await as('bob', () => service.hold(SEAT.id));

      expect(next.created).toBe(true);
    });

    it('requires a user', async () => {
      await expect(as(undefined, () => service.hold(SEAT.id))).rejects.toBeInstanceOf(
        UserRequiredError,
      );
    });

    it('fails with NotFound for an unknown seat, before touching bookings', async () => {
      await expect(
        as('alice', () => service.hold('00000000-0000-4000-8000-00000000dead')),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(await repository.findActiveBySeatIds([SEAT.id], clock.now())).toEqual([]);
    });
  });

  describe('get', () => {
    it('returns the caller’s own booking', async () => {
      const booking = await hold('alice');

      expect(await as('alice', () => service.get(booking.id))).toEqual(booking);
    });

    it('fails with NotFound for an unknown id', async () => {
      await expect(
        as('alice', () => service.get('00000000-0000-4000-8000-00000000dead')),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('fails with NotOwner for someone else’s booking', async () => {
      const booking = await hold('alice');

      await expect(as('bob', () => service.get(booking.id))).rejects.toBeInstanceOf(NotOwnerError);
    });

    it('requires a user, before looking the booking up', async () => {
      await expect(as(undefined, () => service.get('anything'))).rejects.toBeInstanceOf(
        UserRequiredError,
      );
    });

    it('turns a HELD booking past its time into EXPIRED when it is read (F5)', async () => {
      const booking = await hold('alice');
      clock.advanceSeconds(TTL_SECONDS);

      const read = await as('alice', () => service.get(booking.id));

      expect(read.status).toBe('EXPIRED');
      expect((await repository.findById(booking.id))?.status).toBe('EXPIRED');
    });

    it('keeps a HELD booking one second before its time', async () => {
      const booking = await hold('alice');
      clock.advanceSeconds(TTL_SECONDS - 1);

      expect((await as('alice', () => service.get(booking.id))).status).toBe('HELD');
    });

    it('does not expire a CONFIRMED booking, however late it is read', async () => {
      const booking = await hold('alice');
      await as('alice', () => service.confirm(booking.id));
      clock.advanceSeconds(TTL_SECONDS * 10);

      expect((await as('alice', () => service.get(booking.id))).status).toBe('CONFIRMED');
    });

    it('re-reads the booking when the expiry update finds nothing to change', async () => {
      const booking = await hold('alice');
      clock.advanceSeconds(TTL_SECONDS);
      repository.expireResult = 'null';

      const read = await as('alice', () => service.get(booking.id));

      expect(read).toMatchObject({ id: booking.id, status: 'HELD' });
    });

    it('falls back to the booking it loaded when the re-read finds nothing either', async () => {
      const booking = await hold('alice');
      clock.advanceSeconds(TTL_SECONDS);
      repository.expireResult = 'null';
      repository.findByIdAfterNullExpire = 'null';

      const read = await as('alice', () => service.get(booking.id));

      expect(read).toMatchObject({ id: booking.id, status: 'HELD' });
    });
  });

  describe('confirm (F3)', () => {
    it('moves HELD to CONFIRMED', async () => {
      const booking = await hold('alice');

      const confirmed = await as('alice', () => service.confirm(booking.id));

      expect(confirmed).toMatchObject({ id: booking.id, status: 'CONFIRMED' });
      expect((await repository.findById(booking.id))?.status).toBe('CONFIRMED');
    });

    it('returns a CONFIRMED booking unchanged when confirmed again', async () => {
      const booking = await hold('alice');
      const first = await as('alice', () => service.confirm(booking.id));
      clock.advanceSeconds(TTL_SECONDS * 2);

      const again = await as('alice', () => service.confirm(booking.id));

      expect(again).toEqual(first);
    });

    it('fails with HoldExpired once the hold has expired, and the row ends EXPIRED', async () => {
      const booking = await hold('alice');
      clock.advanceSeconds(TTL_SECONDS);

      await expect(as('alice', () => service.confirm(booking.id))).rejects.toBeInstanceOf(
        HoldExpiredError,
      );
      expect((await repository.findById(booking.id))?.status).toBe('EXPIRED');
    });

    it('fails with InvalidState for a CANCELLED booking', async () => {
      const booking = await hold('alice');
      await as('alice', () => service.cancel(booking.id));

      await expect(as('alice', () => service.confirm(booking.id))).rejects.toBeInstanceOf(
        InvalidStateError,
      );
    });

    it('fails with NotOwner for someone else’s booking and leaves it HELD', async () => {
      const booking = await hold('alice');

      await expect(as('bob', () => service.confirm(booking.id))).rejects.toBeInstanceOf(
        NotOwnerError,
      );
      expect((await repository.findById(booking.id))?.status).toBe('HELD');
    });

    it('fails with NotFound for an unknown id', async () => {
      await expect(
        as('alice', () => service.confirm('00000000-0000-4000-8000-00000000dead')),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('requires a user', async () => {
      await expect(as(undefined, () => service.confirm('anything'))).rejects.toBeInstanceOf(
        UserRequiredError,
      );
    });

    it('reports a cancel that won the race as InvalidState', async () => {
      const booking = await hold('alice');
      repository.beforeConfirm = () => void repository.realCancel(booking.id, clock.now());
      repository.confirmResult = 'null';

      await expect(as('alice', () => service.confirm(booking.id))).rejects.toBeInstanceOf(
        InvalidStateError,
      );
    });

    it('reports an expiry that won the race as HoldExpired', async () => {
      const booking = await hold('alice');
      repository.beforeConfirm = () => clock.advanceSeconds(TTL_SECONDS);
      repository.confirmResult = 'null';

      await expect(as('alice', () => service.confirm(booking.id))).rejects.toBeInstanceOf(
        HoldExpiredError,
      );
    });

    it('returns the booking when a confirm by the same user won the race', async () => {
      const booking = await hold('alice');
      repository.beforeConfirm = () => void repository.realConfirm(booking.id, clock.now());
      repository.confirmResult = 'null';

      const result = await as('alice', () => service.confirm(booking.id));

      expect(result).toMatchObject({ id: booking.id, status: 'CONFIRMED' });
    });
  });

  describe('cancel (F4)', () => {
    it('moves HELD to CANCELLED', async () => {
      const booking = await hold('alice');

      const cancelled = await as('alice', () => service.cancel(booking.id));

      expect(cancelled).toMatchObject({ id: booking.id, status: 'CANCELLED' });
      expect((await repository.findById(booking.id))?.status).toBe('CANCELLED');
    });

    it('moves CONFIRMED to CANCELLED', async () => {
      const booking = await hold('alice');
      await as('alice', () => service.confirm(booking.id));

      const cancelled = await as('alice', () => service.cancel(booking.id));

      expect(cancelled.status).toBe('CANCELLED');
    });

    it('returns a CANCELLED booking unchanged when cancelled again', async () => {
      const booking = await hold('alice');
      const first = await as('alice', () => service.cancel(booking.id));

      const again = await as('alice', () => service.cancel(booking.id));

      expect(again).toEqual(first);
    });

    it('fails with InvalidState for a booking whose hold has expired, and the row ends EXPIRED', async () => {
      const booking = await hold('alice');
      clock.advanceSeconds(TTL_SECONDS);

      await expect(as('alice', () => service.cancel(booking.id))).rejects.toBeInstanceOf(
        InvalidStateError,
      );
      expect((await repository.findById(booking.id))?.status).toBe('EXPIRED');
    });

    it('fails with NotOwner for someone else’s booking and leaves it HELD', async () => {
      const booking = await hold('alice');

      await expect(as('bob', () => service.cancel(booking.id))).rejects.toBeInstanceOf(
        NotOwnerError,
      );
      expect((await repository.findById(booking.id))?.status).toBe('HELD');
    });

    it('fails with NotFound for an unknown id', async () => {
      await expect(
        as('alice', () => service.cancel('00000000-0000-4000-8000-00000000dead')),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('requires a user', async () => {
      await expect(as(undefined, () => service.cancel('anything'))).rejects.toBeInstanceOf(
        UserRequiredError,
      );
    });

    it('returns the booking when a cancel by the same user won the race', async () => {
      const booking = await hold('alice');
      repository.beforeCancel = () => void repository.realCancel(booking.id, clock.now());
      repository.cancelResult = 'null';

      const result = await as('alice', () => service.cancel(booking.id));

      expect(result).toMatchObject({ id: booking.id, status: 'CANCELLED' });
    });

    it('reports an expiry that won the race as InvalidState', async () => {
      const booking = await hold('alice');
      repository.beforeCancel = () => clock.advanceSeconds(TTL_SECONDS);
      repository.cancelResult = 'null';

      await expect(as('alice', () => service.cancel(booking.id))).rejects.toBeInstanceOf(
        InvalidStateError,
      );
    });
  });
  describe('error messages', () => {
    it('names the booking in NotFound', async () => {
      await expect(
        as('alice', () => service.get('00000000-0000-4000-8000-00000000dead')),
      ).rejects.toThrow('Booking not found');
    });

    it('says which state a booking cannot be confirmed or cancelled from', async () => {
      const booking = await hold('alice');
      await as('alice', () => service.cancel(booking.id));

      await expect(as('alice', () => service.confirm(booking.id))).rejects.toThrow(
        'A CANCELLED booking cannot be confirmed',
      );

      const expired = await hold('bob', OTHER_SEAT.id);
      clock.advanceSeconds(TTL_SECONDS);
      await expect(as('bob', () => service.cancel(expired.id))).rejects.toThrow(
        'A EXPIRED booking cannot be cancelled',
      );
    });
  });

  describe('log entries (every one carries the ids that trace a request)', () => {
    it('logs a new hold with the seat and the booking', async () => {
      const booking = await hold('alice');

      expect(logged).toEqual([{ msg: 'seat held', seatId: SEAT.id, bookingId: booking.id }]);
    });

    it('logs a repeated hold as such, with the seat and the booking', async () => {
      const booking = await hold('alice');
      logged.length = 0;

      await hold('alice');

      expect(logged).toEqual([
        { msg: 'seat already held by the caller', seatId: SEAT.id, bookingId: booking.id },
      ]);
    });

    it('logs a confirm once, and not a repeated confirm', async () => {
      const booking = await hold('alice');
      logged.length = 0;

      await as('alice', () => service.confirm(booking.id));
      await as('alice', () => service.confirm(booking.id));

      expect(logged).toEqual([{ msg: 'booking confirmed', bookingId: booking.id }]);
    });

    it('logs a cancel once, and not a repeated cancel', async () => {
      const booking = await hold('alice');
      logged.length = 0;

      await as('alice', () => service.cancel(booking.id));
      await as('alice', () => service.cancel(booking.id));

      expect(logged).toEqual([{ msg: 'booking cancelled', bookingId: booking.id }]);
    });

    it('logs an expiry when a hold past its time is read', async () => {
      const booking = await hold('alice');
      clock.advanceSeconds(TTL_SECONDS);
      logged.length = 0;

      await as('alice', () => service.get(booking.id));

      expect(logged).toEqual([{ msg: 'hold expired', bookingId: booking.id }]);
    });
  });

  describe('no write when nothing can change', () => {
    it('does not try to confirm a booking that is not HELD', async () => {
      const cancelled = await hold('alice');
      await as('alice', () => service.cancel(cancelled.id));
      const confirmed = await hold('bob', OTHER_SEAT.id);
      await as('bob', () => service.confirm(confirmed.id));
      repository.calls.confirm = 0;

      await as('bob', () => service.confirm(confirmed.id));
      await expect(as('alice', () => service.confirm(cancelled.id))).rejects.toBeInstanceOf(
        InvalidStateError,
      );

      expect(repository.calls.confirm).toBe(0);
    });

    it('does not try to cancel a booking that is already CANCELLED or EXPIRED', async () => {
      const cancelled = await hold('alice');
      await as('alice', () => service.cancel(cancelled.id));
      const expired = await hold('bob', OTHER_SEAT.id);
      clock.advanceSeconds(TTL_SECONDS);
      repository.calls.cancel = 0;

      await as('alice', () => service.cancel(cancelled.id));
      await expect(as('bob', () => service.cancel(expired.id))).rejects.toBeInstanceOf(
        InvalidStateError,
      );

      expect(repository.calls.cancel).toBe(0);
    });

    it('does not try to expire a CONFIRMED booking, even long after its hold time', async () => {
      const confirmed = await hold('alice');
      await as('alice', () => service.confirm(confirmed.id));
      clock.advanceSeconds(TTL_SECONDS * 2);

      await as('alice', () => service.get(confirmed.id));

      expect(repository.calls.expire).toBe(0);
    });

    it('does not try to expire a hold that is still in time', async () => {
      const waiting = await hold('alice');
      clock.advanceSeconds(TTL_SECONDS - 1);

      await as('alice', () => service.get(waiting.id));

      expect(repository.calls.expire).toBe(0);
    });
  });

  describe('a lost race with expiry', () => {
    it('shows the booking as another request left it, not as it was first read', async () => {
      const booking = await hold('alice');
      clock.advanceSeconds(TTL_SECONDS);
      // Another request expires the same hold between our read and our expiry update.
      repository.beforeExpire = () => void repository.realExpire(booking.id, clock.now());
      repository.expireResult = 'null';

      const read = await as('alice', () => service.get(booking.id));

      expect(read.status).toBe('EXPIRED');
    });
  });
});
