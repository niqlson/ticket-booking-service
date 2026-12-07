import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Booking } from '../../src/bookings/bookings.types.js';
import { FIXTURE_EVENTS, FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';
import type { FakeClock } from './fake-clock.js';

const EVENT = FIXTURE_EVENTS[0];
const SEAT = FIXTURE_SEATS[0];
const OTHER_SEAT = FIXTURE_SEATS[1];
const HOLD_SECONDS = 300;

interface ErrorBody {
  error: { code: string };
  processId: string;
}

/** One running app for one test, with a clock the test moves. */
export interface ApiHarness {
  app: NestFastifyApplication;
  clock: FakeClock;
  close: () => Promise<void>;
}

/**
 * F1-F5 and the error cases over HTTP. The same scenarios run on the in-memory fakes in
 * `npm test` and on PostgreSQL in `npm run test:db`.
 */
export function describeBookingsApi(name: string, make: () => Promise<ApiHarness>): void {
  describe(name, () => {
    let app: NestFastifyApplication;
    let clock: FakeClock;
    let harness: ApiHarness;

    beforeEach(async () => {
      harness = await make();
      ({ app, clock } = harness);
    });

    afterEach(async () => {
      await harness.close();
    });

    const call = (method: 'GET' | 'POST', url: string, user?: string, payload?: object) =>
      app.inject({
        method,
        url,
        payload,
        headers: user === undefined ? {} : { 'x-user-id': user },
      });

    const hold = async (user: string, seatId = SEAT.id): Promise<Booking> => {
      const res = await call('POST', '/bookings', user, { seatId });
      expect(res.statusCode).toBe(201);
      return res.json<Booking>();
    };

    const seatMap = async (user = 'alice') => {
      const res = await call('GET', `/events/${EVENT.id}/seats`, user);
      expect(res.statusCode).toBe(200);
      return res.json<{ id: string; label: string; available: boolean }[]>();
    };

    describe('F1 seat map', () => {
      it('shows every seat of the event as available at first', async () => {
        const seats = await seatMap();

        expect(seats).toHaveLength(FIXTURE_SEATS.filter((s) => s.eventId === EVENT.id).length);
        expect(seats.every((s) => s.available)).toBe(true);
        expect(seats[0]).toEqual({ id: SEAT.id, label: SEAT.label, available: true });
      });

      it('lists the seats in row and number order', async () => {
        const labels = (await seatMap()).map((s) => s.label);

        expect(labels).toEqual(
          FIXTURE_SEATS.filter((s) => s.eventId === EVENT.id).map((s) => s.label),
        );
        expect(labels.slice(8, 11)).toEqual(['A9', 'A10', 'B1']);
      });

      it('marks a held seat as not available', async () => {
        await hold('alice');

        const seats = await seatMap('bob');

        expect(seats.find((s) => s.id === SEAT.id)?.available).toBe(false);
        expect(seats.find((s) => s.id === OTHER_SEAT.id)?.available).toBe(true);
      });
    });

    describe('F2 hold', () => {
      it('creates a HELD booking that expires after the hold duration', async () => {
        const res = await call('POST', '/bookings', 'alice', { seatId: SEAT.id });

        expect(res.statusCode).toBe(201);
        const booking = res.json<Booking>();
        expect(booking).toMatchObject({ seatId: SEAT.id, userId: 'alice', status: 'HELD' });
        expect(new Date(booking.expiresAt).getTime() - clock.now().getTime()).toBe(
          HOLD_SECONDS * 1000,
        );
      });

      it('refuses a seat another user holds with 409 SEAT_TAKEN', async () => {
        await hold('alice');

        const res = await call('POST', '/bookings', 'bob', { seatId: SEAT.id });

        expect(res.statusCode).toBe(409);
        expect(res.json<ErrorBody>().error.code).toBe('SEAT_TAKEN');
      });

      // AC5: holding a seat you already hold returns that hold with 200.
      it('returns the existing hold with 200 when the same user holds again', async () => {
        const first = await hold('alice');

        const again = await call('POST', '/bookings', 'alice', { seatId: SEAT.id });

        expect(again.statusCode).toBe(200);
        expect(again.json<Booking>()).toEqual(first);
      });
    });

    describe('F3 confirm', () => {
      it('moves a HELD booking to CONFIRMED', async () => {
        const held = await hold('alice');

        const res = await call('POST', `/bookings/${held.id}/confirm`, 'alice');

        expect(res.statusCode).toBe(200);
        expect(res.json<Booking>().status).toBe('CONFIRMED');
      });

      // AC5: confirming a CONFIRMED booking returns it unchanged.
      it('returns the same booking with 200 when confirming twice', async () => {
        const held = await hold('alice');
        const first = await call('POST', `/bookings/${held.id}/confirm`, 'alice');
        clock.advanceSeconds(10);

        const second = await call('POST', `/bookings/${held.id}/confirm`, 'alice');

        expect(second.statusCode).toBe(200);
        expect(second.json<Booking>()).toEqual(first.json<Booking>());
      });

      it("refuses another user's booking with 403 NOT_OWNER", async () => {
        const held = await hold('alice');

        const res = await call('POST', `/bookings/${held.id}/confirm`, 'bob');

        expect(res.statusCode).toBe(403);
        expect(res.json<ErrorBody>().error.code).toBe('NOT_OWNER');
      });

      it('refuses an expired hold with 409 HOLD_EXPIRED', async () => {
        const held = await hold('alice');
        clock.advanceSeconds(HOLD_SECONDS);

        const res = await call('POST', `/bookings/${held.id}/confirm`, 'alice');

        expect(res.statusCode).toBe(409);
        expect(res.json<ErrorBody>().error.code).toBe('HOLD_EXPIRED');
        const after = await call('GET', `/bookings/${held.id}`, 'alice');
        expect(after.json<Booking>().status).toBe('EXPIRED');
      });

      it('refuses a CANCELLED booking with 409 INVALID_STATE', async () => {
        const held = await hold('alice');
        await call('POST', `/bookings/${held.id}/cancel`, 'alice');

        const res = await call('POST', `/bookings/${held.id}/confirm`, 'alice');

        expect(res.statusCode).toBe(409);
        expect(res.json<ErrorBody>().error.code).toBe('INVALID_STATE');
      });
    });

    describe('F4 cancel', () => {
      it('cancels a hold and frees the seat for another user', async () => {
        const held = await hold('alice');

        const res = await call('POST', `/bookings/${held.id}/cancel`, 'alice');

        expect(res.statusCode).toBe(200);
        expect(res.json<Booking>().status).toBe('CANCELLED');
        expect((await seatMap('bob')).find((s) => s.id === SEAT.id)?.available).toBe(true);
        await hold('bob');
      });

      it('cancels a CONFIRMED booking', async () => {
        const held = await hold('alice');
        await call('POST', `/bookings/${held.id}/confirm`, 'alice');

        const res = await call('POST', `/bookings/${held.id}/cancel`, 'alice');

        expect(res.json<Booking>().status).toBe('CANCELLED');
      });

      // AC5: cancelling a CANCELLED booking returns it unchanged.
      it('returns the same booking with 200 when cancelling twice', async () => {
        const held = await hold('alice');
        const first = await call('POST', `/bookings/${held.id}/cancel`, 'alice');
        clock.advanceSeconds(10);

        const second = await call('POST', `/bookings/${held.id}/cancel`, 'alice');

        expect(second.statusCode).toBe(200);
        expect(second.json<Booking>()).toEqual(first.json<Booking>());
      });

      it('refuses an EXPIRED booking with 409 INVALID_STATE', async () => {
        const held = await hold('alice');
        clock.advanceSeconds(HOLD_SECONDS);

        const res = await call('POST', `/bookings/${held.id}/cancel`, 'alice');

        expect(res.statusCode).toBe(409);
        expect(res.json<ErrorBody>().error.code).toBe('INVALID_STATE');
      });
    });

    describe('F5 expiry', () => {
      it('frees the seat when the hold passes expiresAt and the old booking ends EXPIRED', async () => {
        const held = await hold('alice');
        clock.advanceSeconds(HOLD_SECONDS - 1);
        expect((await seatMap('bob')).find((s) => s.id === SEAT.id)?.available).toBe(false);

        clock.advanceSeconds(1);

        expect((await seatMap('bob')).find((s) => s.id === SEAT.id)?.available).toBe(true);
        const second = await hold('bob');
        expect(second.id).not.toBe(held.id);
        const old = await call('GET', `/bookings/${held.id}`, 'alice');
        expect(old.json<Booking>().status).toBe('EXPIRED');
      });
    });

    describe('errors', () => {
      it.each([
        ['GET', '/events'],
        ['GET', `/events/${EVENT.id}/seats`],
        ['POST', '/bookings'],
        ['GET', `/bookings/${SEAT.id}`],
        ['POST', `/bookings/${SEAT.id}/confirm`],
        ['POST', `/bookings/${SEAT.id}/cancel`],
      ] as const)('%s %s without X-User-Id is 401 USER_REQUIRED', async (method, url) => {
        const res = await call(method, url);

        expect(res.statusCode).toBe(401);
        const body = res.json<ErrorBody>();
        expect(body.error.code).toBe('USER_REQUIRED');
        expect(body.processId).toBe(res.headers['x-request-id']);
      });

      const UNKNOWN = '00000000-0000-4000-8000-00000000dead';

      it.each([
        ['unknown event', () => call('GET', `/events/${UNKNOWN}/seats`, 'alice')],
        ['unknown seat', () => call('POST', '/bookings', 'alice', { seatId: UNKNOWN })],
        ['unknown booking', () => call('GET', `/bookings/${UNKNOWN}`, 'alice')],
      ])('%s is 404 NOT_FOUND', async (_name, run) => {
        const res = await run();

        expect(res.statusCode).toBe(404);
        expect(res.json<ErrorBody>().error.code).toBe('NOT_FOUND');
      });

      it.each([
        ['a malformed event id', () => call('GET', '/events/nope/seats', 'alice')],
        ['a malformed booking id', () => call('GET', '/bookings/nope', 'alice')],
        ['a missing body', () => call('POST', '/bookings', 'alice')],
        ['a seatId that is not a uuid', () => call('POST', '/bookings', 'alice', { seatId: 'x' })],
      ])('%s is 400 BAD_REQUEST', async (_name, run) => {
        const res = await run();

        expect(res.statusCode).toBe(400);
        expect(res.json<ErrorBody>().error.code).toBe('BAD_REQUEST');
      });

      it("refuses reading another user's booking with 403", async () => {
        const held = await hold('alice');

        const res = await call('GET', `/bookings/${held.id}`, 'bob');

        expect(res.statusCode).toBe(403);
      });
    });
  });
}
