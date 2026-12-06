import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type pg from 'pg';
import { cleanLoadData, connect, rowCounts } from './lib/database.ts';

// `npm run perf:explain` (docs/lab-5/spec.md, AC4): EXPLAIN (ANALYZE, BUFFERS) of every query the
// F1-F5 scenarios run, on the perf database. The SQL is copied from the Prisma repositories
// (src/events/prisma-events.repository.ts, src/bookings/prisma-bookings.repository.ts); a change
// there must be copied here. The four hold statements are the body of the SQL function `hold_seat`
// (prisma/migrations/20261207120000_hold_seat_function), run here one by one so each has its own plan.
// Statements that write run inside a transaction that is rolled back.
//   EXPLAIN_LABEL=baseline npm run perf:explain

const label = process.env.EXPLAIN_LABEL ?? 'local';
const outDir = resolve('docs/lab-5/runs', label);
mkdirSync(outDir, { recursive: true });

const COLUMNS = `id, seat_id AS "seatId", user_id AS "userId", status,
  expires_at AS "expiresAt", created_at AS "createdAt", updated_at AS "updatedAt"`;

const pool = connect();
const out: string[] = [];
const say = (line = ''): void => void out.push(line);

try {
  await cleanLoadData(pool); // plans of the seeded data, not of what a load run left behind
  const counts = await rowCounts(pool);
  const sizes = await pool.query<{ table: string; total: string; rows: string }>(
    `SELECT relname AS table, pg_size_pretty(pg_total_relation_size(oid)) AS total,
            reltuples::bigint::text AS rows
     FROM pg_class WHERE relname IN ('events', 'seats', 'bookings') ORDER BY relname`,
  );
  const indexes = await pool.query<{ tablename: string; indexdef: string }>(
    `SELECT tablename, indexdef FROM pg_indexes
     WHERE schemaname = 'public' AND tablename IN ('events', 'seats', 'bookings')
     ORDER BY tablename, indexname`,
  );
  say(`Row counts: ${JSON.stringify(counts)}`);
  say('');
  say('Table sizes (with indexes) and estimated rows:');
  for (const r of sizes.rows)
    say(`  ${r.table.padEnd(10)} ${r.total.padStart(8)}  ~${r.rows} rows`);
  say('');
  say('Indexes:');
  for (const r of indexes.rows) say(`  ${r.indexdef}`);

  // One event, its seats, a seat that is free, and a user, all from the data itself.
  const event = (await pool.query<{ id: string }>('SELECT id FROM events ORDER BY name LIMIT 1'))
    .rows[0]?.id;
  if (event === undefined) throw new Error('the perf database is empty: run `npm run perf:seed`');
  const seatIds = (
    await pool.query<{ id: string }>('SELECT id FROM seats WHERE event_id = $1::uuid', [event])
  ).rows.map((r) => r.id);
  const freeSeat = (
    await pool.query<{ id: string }>(
      `SELECT s.id FROM seats s WHERE s.event_id = $1::uuid
         AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.seat_id = s.id AND b.status IN ('HELD', 'CONFIRMED'))
       LIMIT 1`,
      [event],
    )
  ).rows[0]?.id;
  if (freeSeat === undefined) throw new Error('no free seat in the first event');
  const now = new Date();
  const later = new Date(now.getTime() + 300_000);

  await explain(
    'F1 GET /events: list',
    'events.list',
    `SELECT id, name, starts_at AS "startsAt" FROM events ORDER BY starts_at, name`,
  );
  await explain(
    'F1 seat map: event by id',
    'events.findById',
    `SELECT id, name, starts_at AS "startsAt" FROM events WHERE id = $1::uuid`,
    [event],
  );
  await explain(
    'F1 seat map: the seats of the event',
    'events.listSeats',
    `SELECT id, event_id AS "eventId", label FROM seats WHERE event_id = $1::uuid`,
    [event],
  );
  await explain(
    `F1 seat map: active bookings of ${seatIds.length} seats`,
    'bookings.findActiveBySeatIds',
    `SELECT ${COLUMNS} FROM bookings
     WHERE seat_id = ANY($1::uuid[]) AND (status = 'CONFIRMED' OR (status = 'HELD' AND expires_at > $2))`,
    [seatIds, now],
  );
  await explain(
    'F2 hold: seat by id',
    'events.findSeat',
    `SELECT id, event_id AS "eventId", label FROM seats WHERE id = $1::uuid`,
    [freeSeat],
  );
  await explain(
    'F2 hold: lock the seat row',
    'bookings.hold (1)',
    `SELECT id FROM seats WHERE id = $1::uuid FOR UPDATE`,
    [freeSeat],
    true,
  );
  await explain(
    'F2 hold: expire old HELD rows of the seat',
    'bookings.hold (2)',
    `UPDATE bookings SET status = 'EXPIRED', updated_at = $2 WHERE seat_id = $1::uuid AND status = 'HELD' AND expires_at <= $2`,
    [freeSeat, now],
    true,
  );
  await explain(
    "F2 hold: the seat's active booking",
    'bookings.hold (3)',
    `SELECT ${COLUMNS} FROM bookings WHERE seat_id = $1::uuid AND (status = 'CONFIRMED' OR (status = 'HELD' AND expires_at > $2)) LIMIT 1`,
    [freeSeat, now],
  );
  await explain(
    'F2 hold: insert',
    'bookings.insertHeld',
    `INSERT INTO bookings (id, seat_id, user_id, status, expires_at, created_at, updated_at)
     VALUES (gen_random_uuid(), $1::uuid, 'load-explain', 'HELD', $3, $2, $2) RETURNING ${COLUMNS}`,
    [freeSeat, now, later],
    true,
  );

  // F3-F5 need a booking to act on: made in the transaction, which is rolled back.
  const insert = `INSERT INTO bookings (id, seat_id, user_id, status, expires_at, created_at, updated_at)
    VALUES (gen_random_uuid(), $1::uuid, 'load-explain', 'HELD', $3, $2, $2) RETURNING id`;
  await explainOnBooking(
    'F3 confirm',
    'bookings.confirm',
    `UPDATE bookings SET status = 'CONFIRMED', updated_at = $2 WHERE id = $1::uuid AND status = 'HELD' AND expires_at > $2 RETURNING ${COLUMNS}`,
  );
  await explainOnBooking(
    'F4 cancel',
    'bookings.cancel',
    `UPDATE bookings SET status = 'CANCELLED', updated_at = $2 WHERE id = $1::uuid AND (status = 'CONFIRMED' OR (status = 'HELD' AND expires_at > $2)) RETURNING ${COLUMNS}`,
  );
  await explainOnBooking(
    'F5 expire',
    'bookings.expire',
    `UPDATE bookings SET status = 'EXPIRED', updated_at = $2 WHERE id = $1::uuid AND status = 'HELD' AND expires_at <= $2 RETURNING ${COLUMNS}`,
    new Date(now.getTime() + 600_000),
  );
  await explainOnBooking(
    'F3-F5 read the booking',
    'bookings.findById',
    `SELECT ${COLUMNS} FROM bookings WHERE id = $1::uuid`,
    undefined,
    true,
  );

  async function explainOnBooking(
    title: string,
    source: string,
    sql: string,
    at: Date = now,
    readOnly = false,
  ): Promise<void> {
    await withTransaction(async (client) => {
      const id = (await client.query<{ id: string }>(insert, [freeSeat, now, later])).rows[0]?.id;
      await run(client, title, source, sql, readOnly ? [id] : [id, at]);
    });
  }

  async function explain(
    title: string,
    source: string,
    sql: string,
    params: unknown[] = [],
    rollback = false,
  ): Promise<void> {
    if (!rollback) return run(pool, title, source, sql, params);
    await withTransaction((client) => run(client, title, source, sql, params));
  }
} finally {
  await pool.end();
}

async function withTransaction(body: (client: pg.PoolClient) => Promise<void>): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await body(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

async function run(
  db: pg.Pool | pg.PoolClient,
  title: string,
  source: string,
  sql: string,
  params: unknown[],
): Promise<void> {
  const plan = await db.query<Record<string, string>>(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`, params);
  say('');
  say(`### ${title}  [${source}]`);
  say(sql.replace(/\s+/g, ' ').trim());
  for (const row of plan.rows) say(row['QUERY PLAN'] ?? '');
}

writeFileSync(`${outDir}/explain.txt`, `${out.join('\n')}\n`);
console.log(out.join('\n'));
