import { PrismaBookingsRepository } from '../../src/bookings/prisma-bookings.repository.js';
import { PrismaEventsRepository } from '../../src/events/prisma-events.repository.js';
import { FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';
import type { PrismaService } from '../../src/infra/prisma/prisma.service.js';
import { describeBookingsRepositoryContract } from '../helpers/bookings-repository.contract.js';
import { describeEventsRepositoryContract } from '../helpers/events-repository.contract.js';
import {
  createTestDatabase,
  prismaServiceFor,
  type TestDatabase,
} from '../helpers/test-database.js';

let db: TestDatabase;
let prisma: PrismaService;

beforeAll(async () => {
  db = await createTestDatabase();
  prisma = prismaServiceFor(db.url);
});

afterAll(async () => {
  await prisma.onModuleDestroy();
  await db.drop();
});

// The same contracts the in-memory fakes satisfy in `npm test`.
describeEventsRepositoryContract('PrismaEventsRepository', () =>
  Promise.resolve({ repository: new PrismaEventsRepository(prisma) }),
);

describeBookingsRepositoryContract('PrismaBookingsRepository', async () => {
  await prisma.$executeRaw`DELETE FROM bookings`;
  return {
    repository: new PrismaBookingsRepository(prisma),
    seatIds: FIXTURE_SEATS.slice(0, 4).map((s) => s.id),
  };
});
