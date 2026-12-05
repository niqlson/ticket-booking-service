import { startApp, type RunningApp } from './support/app-process.js';
import {
  call,
  type BookingDto,
  type ErrorDto,
  type EventDto,
  type SeatDto,
} from './support/http.js';

// E2E level: the built app (`dist/main.js`) as a separate process over real PostgreSQL, reached
// over HTTP only. F1–F4 and the double-booking guarantee; expiry (F5) is in expiry.e2e.spec.ts.

/** Calls `read` until it returns a value; fails after 3 s. */
async function until<T>(read: () => T | undefined): Promise<T> {
  const deadline = Date.now() + 3_000;
  for (;;) {
    const value = read();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('Timed out waiting for the log lines');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe('booking flow over HTTP (built app)', () => {
  let app: RunningApp;
  let eventId: string;
  let seats: SeatDto[];

  beforeAll(async () => {
    app = await startApp({ holdTtlSeconds: 300 });
    const events = await call<EventDto[]>(app, 'GET', '/events', { userId: 'alice' });
    eventId = events.body[0].id;
    seats = (await call<SeatDto[]>(app, 'GET', `/events/${eventId}/seats`, { userId: 'alice' }))
      .body;
  });

  afterAll(async () => {
    await app.stop();
  });

  const seatMap = async (): Promise<Map<string, boolean>> =>
    new Map(
      (await call<SeatDto[]>(app, 'GET', `/events/${eventId}/seats`, { userId: 'alice' })).body.map(
        (s) => [s.id, s.available],
      ),
    );

  const hold = (userId: string, seatId: string) =>
    call<BookingDto & ErrorDto>(app, 'POST', '/bookings', { userId, body: { seatId } });

  it('answers /health without a user', async () => {
    const res = await call(app, 'GET', '/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('rejects a request without X-User-Id with 401 USER_REQUIRED', async () => {
    const res = await call<ErrorDto>(app, 'GET', '/events');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('USER_REQUIRED');
  });

  // F1
  it('lists the seeded events and a seat map with every seat available', async () => {
    const events = await call<EventDto[]>(app, 'GET', '/events', { userId: 'alice' });

    expect(events.status).toBe(200);
    expect(events.body.map((e) => e.name)).toEqual(['Jazz Night', 'Symphony Evening']);
    expect(seats).toHaveLength(30);
    expect(seats.every((s) => s.available)).toBe(true);
    expect(seats[0].label).toBe('A1');
  });

  // F2, F3, F4 on one seat, in order
  it('holds, confirms and cancels a seat, with the seat map following', async () => {
    const seatId = seats[0].id;

    const held = await hold('alice', seatId);
    expect(held.status).toBe(201);
    expect(held.body).toMatchObject({ seatId, userId: 'alice', status: 'HELD' });
    expect((await seatMap()).get(seatId)).toBe(false);

    const again = await hold('alice', seatId);
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(held.body.id);

    const intruder = await hold('bob', seatId);
    expect(intruder.status).toBe(409);
    expect(intruder.body.error.code).toBe('SEAT_TAKEN');

    const foreignConfirm = await call<ErrorDto>(app, 'POST', `/bookings/${held.body.id}/confirm`, {
      userId: 'bob',
    });
    expect(foreignConfirm.status).toBe(403);
    expect(foreignConfirm.body.error.code).toBe('NOT_OWNER');

    const confirmed = await call<BookingDto>(app, 'POST', `/bookings/${held.body.id}/confirm`, {
      userId: 'alice',
    });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.status).toBe('CONFIRMED');
    const confirmedAgain = await call<BookingDto>(
      app,
      'POST',
      `/bookings/${held.body.id}/confirm`,
      { userId: 'alice' },
    );
    expect(confirmedAgain.status).toBe(200);
    expect(confirmedAgain.body).toEqual(confirmed.body);
    expect((await seatMap()).get(seatId)).toBe(false);

    const read = await call<BookingDto>(app, 'GET', `/bookings/${held.body.id}`, {
      userId: 'alice',
    });
    expect(read.body).toEqual(confirmed.body);

    const cancelled = await call<BookingDto>(app, 'POST', `/bookings/${held.body.id}/cancel`, {
      userId: 'alice',
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('CANCELLED');
    const cancelledAgain = await call<BookingDto>(app, 'POST', `/bookings/${held.body.id}/cancel`, {
      userId: 'alice',
    });
    expect(cancelledAgain.body).toEqual(cancelled.body);
    expect((await seatMap()).get(seatId)).toBe(true);

    const invalid = await call<ErrorDto>(app, 'POST', `/bookings/${held.body.id}/confirm`, {
      userId: 'alice',
    });
    expect(invalid.status).toBe(409);
    expect(invalid.body.error.code).toBe('INVALID_STATE');

    const next = await hold('bob', seatId);
    expect(next.status).toBe(201);
  });

  it('answers 404 for an unknown seat and booking, and 400 for a malformed id or body', async () => {
    const unknown = '00000000-0000-4000-8000-00000000dead';

    expect((await hold('alice', unknown)).status).toBe(404);
    expect((await call(app, 'GET', `/bookings/${unknown}`, { userId: 'alice' })).status).toBe(404);
    expect((await call(app, 'GET', '/bookings/not-a-uuid', { userId: 'alice' })).status).toBe(400);
    expect(
      (await call(app, 'POST', '/bookings', { userId: 'alice', body: { seatId: 'x' } })).status,
    ).toBe(400);
  });

  it('gives one of two users racing for one seat the hold and the other 409', async () => {
    const seatId = seats[5].id;

    const [a, b] = await Promise.all([hold('carol', seatId), hold('dave', seatId)]);

    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.error.code).toBe('SEAT_TAKEN');
    expect((await seatMap()).get(seatId)).toBe(false);
  });

  it('runs as another process: the X-Request-Id of a response is the processId in its logs', async () => {
    const res = await call<ErrorDto>(app, 'GET', '/events', { userId: 'erin' });

    expect(res.requestId).toMatch(/^[0-9a-f-]{36}$/);
    // The log line reaches us through a pipe, a moment after the response.
    const lines = await until(() => {
      const found = app.logs().filter((l) => l.processId === res.requestId);
      return found.some((l) => l.msg === 'request completed') ? found : undefined;
    });
    expect(lines.map((l) => l.msg)).toEqual(
      expect.arrayContaining(['request received', 'request completed']),
    );
    expect(lines.every((l) => l.userId === 'erin')).toBe(true);
  });
});
