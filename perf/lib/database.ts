import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import pg from 'pg';
import { LOAD_USER_PREFIX, PERF_DB, adminUrl, perfDatabaseUrl } from './config.ts';

const run = promisify(execFile);

/** Creates the perf database if it is missing and applies the committed migrations to it. */
export async function ensureDatabase(): Promise<void> {
  const admin = new pg.Client({ connectionString: adminUrl() });
  await admin.connect();
  try {
    const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [PERF_DB]);
    if (found.rowCount === 0) await admin.query(`CREATE DATABASE ${PERF_DB}`);
  } finally {
    await admin.end();
  }
  await run('node_modules/.bin/prisma', ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: perfDatabaseUrl() },
  });
}

export function connect(): pg.Pool {
  return new pg.Pool({ connectionString: perfDatabaseUrl(), max: 2 });
}

/** Turns on pg_stat_statements for the perf database; needs the server option from docker-compose. */
export async function enableStatements(pool: pg.Pool): Promise<void> {
  try {
    await pool.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
  } catch (error) {
    throw new Error(
      'pg_stat_statements is not available: recreate the database container with `npm run db:up` ' +
        `(docker-compose.yml loads it). ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

/** Removes what the load scripts booked, so every run starts from the seeded data. */
export async function cleanLoadData(pool: pg.Pool): Promise<void> {
  await pool.query('DELETE FROM bookings WHERE user_id LIKE $1', [`${LOAD_USER_PREFIX}%`]);
  // Dead rows from the delete would make the next run's plans depend on the last run.
  await pool.query('VACUUM (ANALYZE) bookings');
}

export interface RowCounts {
  events: number;
  seats: number;
  bookings: Record<string, number>;
}

export async function rowCounts(pool: pg.Pool): Promise<RowCounts> {
  const [events, seats, bookings] = await Promise.all([
    pool.query<{ n: string }>('SELECT count(*) AS n FROM events'),
    pool.query<{ n: string }>('SELECT count(*) AS n FROM seats'),
    pool.query<{ status: string; n: string }>(
      'SELECT status, count(*) AS n FROM bookings GROUP BY status ORDER BY status',
    ),
  ]);
  return {
    events: Number(events.rows[0]?.n),
    seats: Number(seats.rows[0]?.n),
    bookings: Object.fromEntries(bookings.rows.map((r) => [r.status, Number(r.n)])),
  };
}
