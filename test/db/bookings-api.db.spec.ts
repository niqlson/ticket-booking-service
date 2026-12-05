import { AppModule } from '../../src/app.module.js';
import { Clock } from '../../src/infra/clock/clock.js';
import { describeBookingsApi } from '../helpers/bookings-api.scenarios.js';
import { createTestApp } from '../helpers/create-app.js';
import { FakeClock } from '../helpers/fake-clock.js';
import { createTestDatabase, pointAppAt, type TestDatabase } from '../helpers/test-database.js';

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase();
  pointAppAt(db);
});

afterAll(async () => {
  await db.drop();
});

// AC1: the same F1-F5 scenarios, on the real repositories and PostgreSQL.
describeBookingsApi('bookings API (PostgreSQL)', async () => {
  await db.prisma.$executeRaw`DELETE FROM bookings`;
  const clock = new FakeClock();
  const app = await createTestApp({ imports: [AppModule] }, (builder) =>
    builder.overrideProvider(Clock).useValue(clock),
  );
  return { app, clock, close: () => app.close() };
});
