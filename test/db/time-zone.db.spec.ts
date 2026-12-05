import { FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';
import {
  TEST_DB_TIME_ZONE,
  createTestDatabase,
  type TestDatabase,
} from '../helpers/test-database.js';

const SEAT = FIXTURE_SEATS[0].id;

// AC14: expiry does not depend on the database time zone or on the process TZ.
describe('time columns are timestamptz', () => {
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

  it('has a non-UTC database zone and process zone, and application sessions in UTC', async () => {
    const [{ zone }] = await db.prisma.$queryRaw<
      { zone: string }[]
    >`SELECT current_setting('TimeZone') AS zone`;
    const [{ config }] = await db.prisma.$queryRaw<{ config: string[] }[]>`
      SELECT setconfig AS config FROM pg_db_role_setting
      WHERE setrole = 0 AND setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())`;

    expect(config.join(' ').toLowerCase()).toContain(TEST_DB_TIME_ZONE.toLowerCase());
    expect(new Date('2027-01-01T10:00:00Z').getTimezoneOffset()).not.toBe(0);
    expect(zone).toBe('UTC');
  });

  it('has timestamptz for every time column', async () => {
    const columns = await db.prisma.$queryRaw<
      { table_name: string; column_name: string; data_type: string }[]
    >`
      SELECT table_name, column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name <> '_prisma_migrations'
        AND data_type LIKE 'timestamp%'
      ORDER BY table_name, column_name`;

    expect(columns.map((c) => `${c.table_name}.${c.column_name}: ${c.data_type}`)).toEqual([
      'bookings.created_at: timestamp with time zone',
      'bookings.expires_at: timestamp with time zone',
      'bookings.updated_at: timestamp with time zone',
      'data_migrations.applied_at: timestamp with time zone',
      'events.starts_at: timestamp with time zone',
    ]);
  });

  it('reads back the instant that was written from a JS Date', async () => {
    const instant = new Date('2027-01-01T10:00:00.000Z');
    const booking = await db.prisma.booking.create({
      data: { seatId: SEAT, userId: 'alice', status: 'HELD', expiresAt: instant },
    });

    const read = await db.prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    const [{ utc }] = await db.prisma.$queryRaw<{ utc: string }[]>`
      SELECT to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') AS utc
      FROM bookings WHERE id = ${booking.id}::uuid`;

    expect(read.expiresAt.getTime()).toBe(instant.getTime());
    expect(utc).toBe('2027-01-01T10:00:00');
  });

  it('compares expires_at with a JS Date exactly at the boundary', async () => {
    const instant = new Date('2027-01-01T10:00:00.000Z');
    await db.prisma.booking.create({
      data: { seatId: SEAT, userId: 'alice', status: 'HELD', expiresAt: instant },
    });
    const before = new Date(instant.getTime() - 1);

    const [row] = await db.prisma.$queryRaw<{ atBoundary: boolean; justBefore: boolean }[]>`
      SELECT expires_at <= ${instant} AS "atBoundary", expires_at > ${before} AS "justBefore"
      FROM bookings`;

    expect(row).toEqual({ atBoundary: true, justBefore: true });
  });

  // The same comparison must give the same answer whatever zone the session is in: with a
  // `timestamp` column the session zone decided it.
  it.each(['UTC', 'Asia/Tokyo', 'America/Los_Angeles', 'Pacific/Kiritimati'])(
    'compares expires_at with now() the same way in a %s session',
    async (zone) => {
      const now = Date.now();
      await db.prisma.booking.create({
        data: { seatId: SEAT, userId: 'a', status: 'HELD', expiresAt: new Date(now + 5 * 60_000) },
      });
      await db.prisma.booking.create({
        data: {
          seatId: SEAT,
          userId: 'b',
          status: 'EXPIRED',
          expiresAt: new Date(now - 5 * 60_000),
        },
      });

      const rows = await db.prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL TIME ZONE '${zone}'`);
        return tx.$queryRaw<{ userId: string; future: boolean }[]>`
          SELECT user_id AS "userId", expires_at > now() AS future FROM bookings ORDER BY user_id`;
      });

      expect(rows).toEqual([
        { userId: 'a', future: true },
        { userId: 'b', future: false },
      ]);
    },
  );

  it('stores now()-based values as the real instant', async () => {
    await db.prisma.$executeRaw`
      INSERT INTO bookings (id, seat_id, user_id, status, expires_at, updated_at)
      VALUES (gen_random_uuid(), ${SEAT}::uuid, 'alice', 'HELD', now() + interval '5 minutes', now())`;

    const [booking] = await db.prisma.booking.findMany();

    // created_at comes from the column default, expires_at and updated_at from now().
    expect(Math.abs(booking.createdAt.getTime() - Date.now())).toBeLessThan(10_000);
    expect(Math.abs(booking.updatedAt.getTime() - Date.now())).toBeLessThan(10_000);
    expect(Math.abs(booking.expiresAt.getTime() - (Date.now() + 5 * 60_000))).toBeLessThan(10_000);
  });
});
