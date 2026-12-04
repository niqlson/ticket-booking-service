import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../../src/app.module.js';
import { createTestApp } from '../helpers/create-app.js';
import { LogCapture } from '../helpers/log-capture.js';
import { createTestDatabase, pointAppAt, type TestDatabase } from '../helpers/test-database.js';

interface SeatView {
  id: string;
  label: string;
  available: boolean;
}

// AC9: the seat map runs the same number of queries for 10 seats and for 200 (no N+1).
describe('GET /events/:id/seats query count', () => {
  let db: TestDatabase;
  let app: NestFastifyApplication;
  const logs = new LogCapture();

  /** An event with `count` seats; every third seat is held and every fifth confirmed. */
  async function eventWithSeats(count: number): Promise<{ eventId: string; taken: number }> {
    const eventId = randomUUID();
    await db.prisma.event.create({
      data: { id: eventId, name: `Event of ${count}`, startsAt: new Date('2027-06-01T18:00:00Z') },
    });
    const seats = Array.from({ length: count }, (_, i) => ({
      id: randomUUID(),
      eventId,
      label: `R${i + 1}`,
    }));
    await db.prisma.seat.createMany({ data: seats });
    const future = new Date(Date.now() + 3_600_000);
    const bookings = seats.flatMap((seat, i) => {
      const status = i % 5 === 0 ? 'CONFIRMED' : i % 3 === 0 ? 'HELD' : null;
      return status === null
        ? []
        : [{ seatId: seat.id, userId: 'someone', status, expiresAt: future } as const];
    });
    await db.prisma.booking.createMany({ data: bookings });
    return { eventId, taken: bookings.length };
  }

  async function seatMap(eventId: string): Promise<{ seats: SeatView[]; queries: number }> {
    logs.clear();
    const processId = randomUUID();
    const res = await app.inject({
      method: 'GET',
      url: `/events/${eventId}/seats`,
      headers: { 'x-user-id': 'reader', 'x-request-id': processId },
    });
    expect(res.statusCode).toBe(200);
    const queries = logs.lines().filter((l) => l.msg === 'db query' && l.processId === processId);
    return { seats: res.json<SeatView[]>(), queries: queries.length };
  }

  beforeAll(async () => {
    db = await createTestDatabase();
    pointAppAt(db);
    app = await createTestApp({ imports: [AppModule] }, undefined, logs);
  });

  afterAll(async () => {
    await app.close();
    await db.drop();
  });

  it('runs 3 queries (event, seats, active bookings) whatever the number of seats', async () => {
    const small = await eventWithSeats(10);
    const large = await eventWithSeats(200);

    const [a, b] = [await seatMap(small.eventId), await seatMap(large.eventId)];

    expect(a.seats).toHaveLength(10);
    expect(b.seats).toHaveLength(200);
    expect(a.queries).toBe(3);
    expect(b.queries).toBe(a.queries);
  });

  it('still marks held and confirmed seats as taken', async () => {
    const { eventId, taken } = await eventWithSeats(200);

    const { seats } = await seatMap(eventId);

    expect(seats.filter((s) => !s.available)).toHaveLength(taken);
  });
});
