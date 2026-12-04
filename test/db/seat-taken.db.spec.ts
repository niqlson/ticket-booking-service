import { SeatTakenError } from '../../src/common/errors/domain.errors.js';
import { PrismaBookingsRepository } from '../../src/bookings/prisma-bookings.repository.js';
import { FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';
import type { PrismaService } from '../../src/infra/prisma/prisma.service.js';
import {
  createTestDatabase,
  prismaServiceFor,
  type TestDatabase,
} from '../helpers/test-database.js';

const SEAT = FIXTURE_SEATS[0].id;
const NOW = new Date('2027-01-01T10:00:00.000Z');
const input = (userId: string, seatId = SEAT) => ({
  seatId,
  userId,
  now: NOW,
  expiresAt: new Date(NOW.getTime() + 300_000),
});

// AC13: the real unique violation from the partial index comes back as SeatTakenError (409).
describe('PrismaBookingsRepository.insertHeld on a seat with an active booking', () => {
  let db: TestDatabase;
  let prisma: PrismaService;
  let repo: PrismaBookingsRepository;

  beforeAll(async () => {
    db = await createTestDatabase();
    prisma = prismaServiceFor(db.url);
    repo = new PrismaBookingsRepository(prisma);
  });

  afterAll(async () => {
    await prisma.onModuleDestroy();
    await db.drop();
  });

  beforeEach(async () => {
    await prisma.$executeRaw`DELETE FROM bookings`;
  });

  it('throws SeatTakenError when the seat is HELD', async () => {
    await repo.insertHeld(input('alice'));

    await expect(repo.insertHeld(input('bob'))).rejects.toBeInstanceOf(SeatTakenError);
    expect(await db.prisma.booking.count()).toBe(1);
  });

  it('throws SeatTakenError when the seat is CONFIRMED', async () => {
    const held = await repo.insertHeld(input('alice'));
    await repo.confirm(held.id, NOW);

    await expect(repo.insertHeld(input('bob'))).rejects.toBeInstanceOf(SeatTakenError);
  });

  it('does not map other database errors: an unknown seat is not SEAT_TAKEN', async () => {
    const unknownSeat = '00000000-0000-4000-8000-00000000dead';

    const error: unknown = await repo
      .insertHeld(input('alice', unknownSeat))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(SeatTakenError);
  });
});
