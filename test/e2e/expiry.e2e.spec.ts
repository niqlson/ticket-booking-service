import { startApp, type RunningApp } from './support/app-process.js';
import {
  call,
  type BookingDto,
  type ErrorDto,
  type EventDto,
  type SeatDto,
} from './support/http.js';

// E2E level, F5: a hold lasts HOLD_TTL_SECONDS (2 here), then the seat is free again.

describe('hold expiry over HTTP (built app, HOLD_TTL_SECONDS=2)', () => {
  let app: RunningApp;
  let eventId: string;
  let seatId: string;

  beforeAll(async () => {
    app = await startApp({ holdTtlSeconds: 2 });
    const events = await call<EventDto[]>(app, 'GET', '/events', { userId: 'alice' });
    eventId = events.body[0].id;
    const seats = await call<SeatDto[]>(app, 'GET', `/events/${eventId}/seats`, {
      userId: 'alice',
    });
    seatId = seats.body[0].id;
  });

  afterAll(async () => {
    await app.stop();
  });

  const isAvailable = async (): Promise<boolean> => {
    const seats = await call<SeatDto[]>(app, 'GET', `/events/${eventId}/seats`, {
      userId: 'bob',
    });
    return seats.body.find((s) => s.id === seatId)?.available ?? false;
  };

  it('frees the seat after the hold time, refuses the late confirm, and lets another user hold', async () => {
    const held = await call<BookingDto>(app, 'POST', '/bookings', {
      userId: 'alice',
      body: { seatId },
    });
    expect(held.status).toBe(201);
    expect(await isAvailable()).toBe(false);

    await new Promise((resolve) => setTimeout(resolve, 2_200));

    expect(await isAvailable()).toBe(true);
    const late = await call<ErrorDto>(app, 'POST', `/bookings/${held.body.id}/confirm`, {
      userId: 'alice',
    });
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('HOLD_EXPIRED');
    const read = await call<BookingDto>(app, 'GET', `/bookings/${held.body.id}`, {
      userId: 'alice',
    });
    expect(read.body.status).toBe('EXPIRED');

    const next = await call<BookingDto>(app, 'POST', '/bookings', {
      userId: 'bob',
      body: { seatId },
    });
    expect(next.status).toBe(201);
    expect(next.body.userId).toBe('bob');
  });
});
