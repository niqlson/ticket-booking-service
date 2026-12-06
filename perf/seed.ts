import { PERF_DB, seedSizes } from './lib/config.ts';
import { connect, enableStatements, ensureDatabase, rowCounts } from './lib/database.ts';

// `npm run perf:seed`: a database large enough for realistic query plans (docs/lab-5/spec.md, AC1).
// Safe to run again: when the data is already there it changes nothing. PERF_RESET=1 starts over.

const sizes = seedSizes();
await ensureDatabase();
const pool = connect();
try {
  await enableStatements(pool);
  if (process.env.PERF_RESET === '1') {
    await pool.query('TRUNCATE bookings, seats, events CASCADE');
  }
  const before = await rowCounts(pool);
  const wantSeats = sizes.events * sizes.seatsPerEvent;
  if (before.events === sizes.events && before.seats === wantSeats) {
    console.log(`${PERF_DB} is already seeded, nothing to do`);
  } else if (before.events > 0 || before.seats > 0) {
    throw new Error(`${PERF_DB} holds other data: run again with PERF_RESET=1 to replace it`);
  } else {
    await seed();
  }
  console.log(`Row counts in ${PERF_DB}:`, JSON.stringify(await rowCounts(pool)));
} finally {
  await pool.end();
}

async function seed(): Promise<void> {
  await pool.query(
    `INSERT INTO events (id, name, starts_at)
     SELECT gen_random_uuid(), 'Perf event ' || lpad(g::text, 3, '0'), now() + make_interval(days => g)
     FROM generate_series(1, $1::int) AS g`,
    [sizes.events],
  );
  // Labels A1..A50, B1..B50, ...: the shape the seat map sorts.
  await pool.query(
    `INSERT INTO seats (id, event_id, label)
     SELECT gen_random_uuid(), e.id, chr(65 + ((n - 1) / 50)) || (((n - 1) % 50) + 1)
     FROM events e CROSS JOIN generate_series(1, $1::int) AS n`,
    [sizes.seatsPerEvent],
  );
  // One CONFIRMED booking on every tenth seat (the partial unique index allows one per seat).
  await pool.query(
    `INSERT INTO bookings (id, seat_id, user_id, status, expires_at, created_at, updated_at)
     SELECT gen_random_uuid(), id, 'past-' || (rn % 5000), 'CONFIRMED',
            now() - interval '30 days', now() - interval '31 days', now() - interval '30 days'
     FROM (SELECT id, row_number() OVER (ORDER BY id) AS rn FROM seats) s
     WHERE rn % 10 = 0`,
  );
  // Past holds that ended: random seats, mostly EXPIRED, some CANCELLED, over the last 90 days.
  await pool.query(
    `WITH ids AS (SELECT array_agg(id) AS all_ids FROM seats),
     rows AS (
       SELECT i, now() - random() * interval '90 days' AS created
       FROM generate_series(1, $1::int) AS i
     )
     INSERT INTO bookings (id, seat_id, user_id, status, expires_at, created_at, updated_at)
     SELECT gen_random_uuid(),
            ids.all_ids[1 + floor(random() * cardinality(ids.all_ids))::int],
            'past-' || (rows.i % 5000),
            CASE WHEN random() < 0.6 THEN 'EXPIRED' ELSE 'CANCELLED' END::"BookingStatus",
            rows.created + interval '5 minutes', rows.created, rows.created + interval '5 minutes'
     FROM rows CROSS JOIN ids`,
    [sizes.pastBookings],
  );
  await pool.query('VACUUM (ANALYZE) events, seats, bookings');
}
