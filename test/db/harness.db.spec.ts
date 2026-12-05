import { FIXTURE_EVENTS, FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';
import { seedFixture } from '../../src/infra/prisma/seed-fixture.js';
import { createTestDatabase, databaseExists, type TestDatabase } from '../helpers/test-database.js';

// AC11: `npm run test:db` works against the docker-compose PostgreSQL with a throwaway database.
describe('test database harness', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.drop();
  });

  it('applies the committed migrations: four tables and the active-seat index', async () => {
    const tables = await db.prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
      ORDER BY tablename`;
    const indexes = await db.prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes WHERE indexname = 'bookings_active_seat_key'`;

    expect(tables.map((t) => t.tablename)).toEqual([
      'bookings',
      'data_migrations',
      'events',
      'seats',
    ]);
    expect(indexes).toHaveLength(1);
    expect(indexes[0].indexdef).toMatch(/UNIQUE INDEX .* \(seat_id\) WHERE/);
  });

  it('seeds the fixture, and seeding again changes nothing', async () => {
    await seedFixture(db.prisma);

    expect(await db.prisma.event.count()).toBe(FIXTURE_EVENTS.length);
    expect(await db.prisma.seat.count()).toBe(FIXTURE_SEATS.length);
  });

  it('drops the database it created', async () => {
    const other = await createTestDatabase({ seed: false });
    expect(await databaseExists(other.name)).toBe(true);

    await other.drop();

    expect(await databaseExists(other.name)).toBe(false);
  });
});
