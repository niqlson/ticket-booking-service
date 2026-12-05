import pg from 'pg';
import type { Logger } from 'pino';
import { readSqlFiles } from './sql-files.js';

/** Advisory lock key: two instances starting at once apply data migrations one after the other. */
const DATA_MIGRATIONS_LOCK = 4_020_001;

/**
 * Step 2 of the container start: every file in `dir` not yet in `data_migrations`, in name order.
 * Each file runs in its own transaction together with its `data_migrations` row, so it is applied
 * exactly once. A failing file is rolled back and stops the start. Files must update data only
 * (no DDL) and keep their batches small: they run before the app takes traffic.
 */
export async function runDataMigrations(
  databaseUrl: string,
  dir: string,
  log: Logger,
): Promise<string[]> {
  const files = await readSqlFiles(dir);
  const applied: string[] = [];
  if (files.length > 0) {
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      await client.query(`SET lock_timeout = '5s'`);
      await client.query('SELECT pg_advisory_lock($1)', [DATA_MIGRATIONS_LOCK]);
      const done = await client.query<{ name: string }>('SELECT name FROM data_migrations');
      const doneNames = new Set(done.rows.map((row) => row.name));
      for (const file of files.filter((f) => !doneNames.has(f.name))) {
        await client.query('BEGIN');
        try {
          await client.query(file.sql);
          await client.query('INSERT INTO data_migrations (name) VALUES ($1)', [file.name]);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw new Error(`data migration ${file.name} failed`, { cause: error });
        }
        applied.push(file.name);
        log.info({ msg: 'data migration applied', name: file.name });
      }
    } finally {
      await client.end(); // ends the session, which releases the advisory lock
    }
  }
  log.info({ msg: 'data migrations applied', count: applied.length });
  return applied;
}
