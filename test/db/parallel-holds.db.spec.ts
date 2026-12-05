import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../../src/app.module.js';
import { FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';
import { createTestApp } from '../helpers/create-app.js';
import { LogCapture } from '../helpers/log-capture.js';
import { createTestDatabase, pointAppAt, type TestDatabase } from '../helpers/test-database.js';

const SEAT = FIXTURE_SEATS[0].id;
const USERS = Array.from({ length: 20 }, (_, i) => `user-${i}`);

async function holdInParallel(app: NestFastifyApplication, seatId: string) {
  return Promise.all(
    USERS.map((user) =>
      app.inject({
        method: 'POST',
        url: '/bookings',
        payload: { seatId },
        headers: { 'x-user-id': user },
      }),
    ),
  );
}

function expectOneWinner(responses: Awaited<ReturnType<typeof holdInParallel>>): void {
  const statuses = responses.map((r) => r.statusCode).sort();
  expect(statuses.filter((s) => s === 201)).toHaveLength(1);
  expect(statuses.filter((s) => s === 409)).toHaveLength(19);
  for (const r of responses.filter((r) => r.statusCode === 409)) {
    expect(r.json<{ error: { code: string } }>().error.code).toBe('SEAT_TAKEN');
  }
}

async function bootApp(db: TestDatabase, logs = new LogCapture()): Promise<NestFastifyApplication> {
  pointAppAt(db);
  return createTestApp({ imports: [AppModule] }, undefined, logs);
}

// AC3: 20 users hold one seat at the same moment; exactly one wins.
describe('20 parallel holds on one seat', () => {
  let db: TestDatabase;
  let app: NestFastifyApplication;
  const logs = new LogCapture();

  beforeAll(async () => {
    db = await createTestDatabase();
    app = await bootApp(db, logs);
  });

  afterAll(async () => {
    await app.close();
    await db.drop();
  });

  it('gives one 201, nineteen 409 SEAT_TAKEN and one active row', async () => {
    const responses = await holdInParallel(app, SEAT);

    expectOneWinner(responses);
    const winner = responses.find((r) => r.statusCode === 201)!;
    const rows = await db.prisma.booking.findMany({ where: { seatId: SEAT } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'HELD', id: winner.json<{ id: string }>().id });
  });

  it('does the same on several seats at once', async () => {
    const seats = FIXTURE_SEATS.slice(1, 5).map((s) => s.id);

    const rounds = await Promise.all(seats.map((seatId) => holdInParallel(app, seatId)));

    rounds.forEach(expectOneWinner);
    expect(await db.prisma.booking.count({ where: { seatId: { in: seats } } })).toBe(4);
  });

  it('keeps the winner after the rest are refused', async () => {
    const responses = await holdInParallel(app, FIXTURE_SEATS[10].id);

    const winner = responses.find((r) => r.statusCode === 201)!.json<{ userId: string }>().userId;
    const [row] = await db.prisma.booking.findMany({ where: { seatId: FIXTURE_SEATS[10].id } });
    expect(row.userId).toBe(winner);
  });
});

// The row lock does the work on its own: with the safety-net index removed, the result is the same.
describe('20 parallel holds with the partial unique index dropped', () => {
  let db: TestDatabase;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = await createTestDatabase();
    await db.prisma.$executeRawUnsafe('DROP INDEX bookings_active_seat_key');
    app = await bootApp(db);
  });

  afterAll(async () => {
    await app.close();
    await db.drop();
  });

  it('still gives exactly one success', async () => {
    const responses = await holdInParallel(app, SEAT);

    expectOneWinner(responses);
    expect(await db.prisma.booking.count({ where: { seatId: SEAT } })).toBe(1);
  });
});
