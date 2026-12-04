import { FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';
import { createTestDatabase, type TestDatabase } from '../helpers/test-database.js';

const [SEAT, OTHER_SEAT] = FIXTURE_SEATS.map((s) => s.id);

// AC4: a direct INSERT of a second HELD or CONFIRMED row for a seat is rejected by the index.
describe('partial unique index bookings_active_seat_key', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.drop();
  });

  beforeEach(async () => {
    await db.prisma.$executeRaw`DELETE FROM bookings`;
  });

  const insert = (seatId: string, status: string, user = 'alice') =>
    db.prisma.$executeRaw`
      INSERT INTO bookings (id, seat_id, user_id, status, expires_at, updated_at)
      VALUES (gen_random_uuid(), ${seatId}::uuid, ${user}, ${status}::"BookingStatus",
              now() + interval '5 minutes', now())`;

  it.each([
    ['HELD', 'HELD'],
    ['HELD', 'CONFIRMED'],
    ['CONFIRMED', 'HELD'],
    ['CONFIRMED', 'CONFIRMED'],
  ])('rejects a %s row when the seat already has a %s one', async (second, first) => {
    await insert(SEAT, first);

    await expect(insert(SEAT, second, 'bob')).rejects.toThrow(/bookings_active_seat_key/);
    expect(await db.prisma.booking.count({ where: { seatId: SEAT } })).toBe(1);
  });

  it('allows any number of CANCELLED and EXPIRED rows next to one active row', async () => {
    await insert(SEAT, 'CANCELLED');
    await insert(SEAT, 'CANCELLED');
    await insert(SEAT, 'EXPIRED');
    await insert(SEAT, 'HELD');

    expect(await db.prisma.booking.count({ where: { seatId: SEAT } })).toBe(4);
  });

  it('allows a new active row once the active one is cancelled or expired', async () => {
    await insert(SEAT, 'HELD');
    await db.prisma
      .$executeRaw`UPDATE bookings SET status = 'CANCELLED' WHERE seat_id = ${SEAT}::uuid`;
    await insert(SEAT, 'HELD');
    await db.prisma
      .$executeRaw`UPDATE bookings SET status = 'EXPIRED' WHERE seat_id = ${SEAT}::uuid AND status = 'HELD'`;
    await insert(SEAT, 'CONFIRMED');

    expect(await db.prisma.booking.count({ where: { seatId: SEAT, status: 'CONFIRMED' } })).toBe(1);
  });

  it('is per seat: another seat can be held at the same time', async () => {
    await insert(SEAT, 'HELD');

    await insert(OTHER_SEAT, 'HELD');

    expect(await db.prisma.booking.count()).toBe(2);
  });
});
