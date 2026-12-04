import type { BookingsRepository } from '../../src/bookings/bookings.repository.js';

export interface RepositoryUnderTest {
  repository: BookingsRepository;
  /** At least four seat ids the repository accepts. */
  seatIds: string[];
  close?: () => Promise<void>;
}

const NOW = new Date('2027-01-01T10:00:00.000Z');
const at = (seconds: number): Date => new Date(NOW.getTime() + seconds * 1000);

/**
 * What every BookingsRepository must do. Run against the in-memory repository in `npm test` and
 * against the Prisma one in `npm run test:db`, so both keep the same conditional semantics.
 */
export function describeBookingsRepositoryContract(
  name: string,
  create: () => Promise<RepositoryUnderTest>,
): void {
  describe(`${name} satisfies the BookingsRepository contract`, () => {
    let sut: RepositoryUnderTest;
    let repo: BookingsRepository;
    let seat: string[];

    beforeEach(async () => {
      sut = await create();
      repo = sut.repository;
      seat = sut.seatIds;
    });

    afterEach(async () => {
      await sut.close?.();
    });

    const hold = (seatId: string, userId: string, now = NOW, ttlSeconds = 300) =>
      repo.hold({ seatId, userId, now, expiresAt: new Date(now.getTime() + ttlSeconds * 1000) });

    const held = async (seatId: string, userId = 'alice', ttlSeconds = 300) => {
      const outcome = await hold(seatId, userId, NOW, ttlSeconds);
      expect(outcome.kind).toBe('created');
      return outcome.booking;
    };

    it('hold inserts a HELD booking', async () => {
      const outcome = await hold(seat[0], 'alice');

      expect(outcome.kind).toBe('created');
      expect(outcome.booking).toMatchObject({
        seatId: seat[0],
        userId: 'alice',
        status: 'HELD',
        expiresAt: at(300),
      });
      expect(await repo.findById(outcome.booking.id)).toEqual(outcome.booking);
    });

    it('hold returns the active booking and inserts nothing when the seat is held', async () => {
      const first = await held(seat[0], 'alice');

      const outcome = await hold(seat[0], 'bob', at(10));

      expect(outcome).toEqual({ kind: 'occupied', booking: first });
      expect(await repo.findActiveBySeatIds([seat[0]], at(10))).toEqual([first]);
    });

    it('hold returns the active booking when the seat is CONFIRMED', async () => {
      const first = await held(seat[0], 'alice');
      const confirmed = await repo.confirm(first.id, at(5));

      const outcome = await hold(seat[0], 'bob', at(10));

      expect(outcome).toEqual({ kind: 'occupied', booking: confirmed });
    });

    it('hold sets the seat’s expired HELD rows to EXPIRED before inserting', async () => {
      const old = await held(seat[0], 'alice', 60);

      const outcome = await hold(seat[0], 'bob', at(60));

      expect(outcome.kind).toBe('created');
      expect(await repo.findById(old.id)).toMatchObject({ status: 'EXPIRED', updatedAt: at(60) });
    });

    it('confirm turns an unexpired HELD booking into CONFIRMED', async () => {
      const b = await held(seat[0]);

      const confirmed = await repo.confirm(b.id, at(10));

      expect(confirmed).toMatchObject({ id: b.id, status: 'CONFIRMED', updatedAt: at(10) });
    });

    it('confirm changes nothing for an expired, CONFIRMED or missing booking', async () => {
      const expired = await held(seat[0], 'alice', 60);
      const done = await held(seat[1]);
      await repo.confirm(done.id, at(1));

      expect(await repo.confirm(expired.id, at(60))).toBeNull();
      expect(await repo.findById(expired.id)).toEqual(expired);
      expect(await repo.confirm(done.id, at(2))).toBeNull();
      expect(await repo.confirm('00000000-0000-4000-8000-00000000dead', at(2))).toBeNull();
    });

    it('cancel turns an unexpired HELD or a CONFIRMED booking into CANCELLED', async () => {
      const a = await held(seat[0]);
      const b = await held(seat[1]);
      await repo.confirm(b.id, at(1));

      expect(await repo.cancel(a.id, at(10))).toMatchObject({ status: 'CANCELLED' });
      expect(await repo.cancel(b.id, at(10))).toMatchObject({ status: 'CANCELLED' });
    });

    it('cancel changes nothing for an expired or CANCELLED booking', async () => {
      const expired = await held(seat[0], 'alice', 60);
      const cancelled = await held(seat[1]);
      await repo.cancel(cancelled.id, at(1));

      expect(await repo.cancel(expired.id, at(60))).toBeNull();
      expect(await repo.findById(expired.id)).toEqual(expired);
      expect(await repo.cancel(cancelled.id, at(2))).toBeNull();
    });

    it('expire turns only a HELD booking past expiresAt into EXPIRED', async () => {
      const b = await held(seat[0], 'alice', 60);

      expect(await repo.expire(b.id, at(59))).toBeNull();
      expect(await repo.expire(b.id, at(60))).toMatchObject({
        status: 'EXPIRED',
        updatedAt: at(60),
      });
      expect(await repo.expire(b.id, at(61))).toBeNull();
    });

    it('findActiveBySeatIds returns only active bookings of the given seats', async () => {
      const heldBooking = await held(seat[0], 'alice');
      const confirmed = await repo.confirm((await held(seat[1], 'bob')).id, at(1));
      await repo.cancel((await held(seat[2], 'carol')).id, at(1));
      await held(seat[3], 'dave', 10); // HELD, but past expiresAt at the query time

      const active = await repo.findActiveBySeatIds([seat[0], seat[1], seat[2], seat[3]], at(20));

      expect(active).toHaveLength(2);
      expect(active).toEqual(expect.arrayContaining([heldBooking, confirmed]));
      expect(await repo.findActiveBySeatIds([seat[2]], at(20))).toEqual([]);
      expect(await repo.findActiveBySeatIds([], at(20))).toEqual([]);
    });

    it('findById returns null for an unknown id', async () => {
      expect(await repo.findById('00000000-0000-4000-8000-00000000dead')).toBeNull();
    });
  });
}
