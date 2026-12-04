import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../../src/app.module.js';
import { FIXTURE_EVENTS, FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';
import { Clock } from '../../src/infra/clock/clock.js';
import { createTestApp } from '../helpers/create-app.js';
import { FakeClock } from '../helpers/fake-clock.js';
import { createTestDatabase, pointAppAt, type TestDatabase } from '../helpers/test-database.js';

const SEAT = FIXTURE_SEATS[0].id;
const statusInTable = async (db: TestDatabase): Promise<string[]> =>
  (await db.prisma.booking.findMany({ where: { seatId: SEAT } })).map((b) => b.status);

// Known limit (audit): expiry is lazy. The seat is free as soon as expiresAt passes, but the row
// keeps status HELD until something touches it, so a reader of the raw table sees a stale status.
describe('lazy expiry of a hold', () => {
  let db: TestDatabase;
  let app: NestFastifyApplication;
  const clock = new FakeClock();

  beforeAll(async () => {
    db = await createTestDatabase();
    pointAppAt(db);
    app = await createTestApp({ imports: [AppModule] }, (b) =>
      b.overrideProvider(Clock).useValue(clock),
    );
  });

  afterAll(async () => {
    await app.close();
    await db.drop();
  });

  it('frees the seat on read, leaves the row HELD, and settles it when it is touched', async () => {
    const headers = { 'x-user-id': 'alice' };
    const held = await app.inject({
      method: 'POST',
      url: '/bookings',
      payload: { seatId: SEAT },
      headers,
    });
    const { id } = held.json<{ id: string }>();
    clock.advanceSeconds(301); // past the 300 s default

    const map = await app.inject({
      method: 'GET',
      url: `/events/${FIXTURE_EVENTS[0].id}/seats`,
      headers,
    });
    const seat = map.json<{ id: string; available: boolean }[]>().find((s) => s.id === SEAT);

    expect(seat?.available).toBe(true); // the API says free
    expect(await statusInTable(db)).toEqual(['HELD']); // the table still says HELD

    const touched = await app.inject({ method: 'GET', url: `/bookings/${id}`, headers });

    expect(touched.json<{ status: string }>().status).toBe('EXPIRED');
    expect(await statusInTable(db)).toEqual(['EXPIRED']);
  });
});
