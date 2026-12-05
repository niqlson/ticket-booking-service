import pg from 'pg';
import type { Logger } from 'pino';
import { readSqlFiles } from './sql-files.js';

/** Advisory lock key: only one instance builds indexes at a time; the others skip the step. */
const INDEXES_LOCK = 4_020_002;

/** The only statement an index file may hold. The name is captured to find an invalid leftover. */
const INDEX_STATEMENT =
  /^CREATE\s+(?:UNIQUE\s+)?INDEX\s+CONCURRENTLY\s+IF\s+NOT\s+EXISTS\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+ON\s[^;]+;?$/i;

export interface IndexResult {
  /** The lock was held by another instance, so nothing ran. */
  skipped: boolean;
  /** Index names that exist and are valid after the step. */
  ensured: string[];
  /** Files that were rejected or failed; logged, never thrown. */
  failed: string[];
}

function statementOf(sql: string): string {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join(' ')
    .trim();
}

/**
 * Step 4 of the container start, run after the app listens: each file in `dir` holds one
 * `CREATE INDEX CONCURRENTLY IF NOT EXISTS`. CONCURRENTLY does not block writes, and running
 * outside the start-up path means an index that takes an hour cannot fail the start. A failed
 * concurrent build leaves an INVALID index that IF NOT EXISTS would skip forever, so an invalid
 * index of the same name is dropped and built again. A failure is logged and the next file runs.
 */
export async function createIndexes(
  databaseUrl: string,
  dir: string,
  log: Logger,
): Promise<IndexResult> {
  const result: IndexResult = { skipped: false, ensured: [], failed: [] };
  const files = await readSqlFiles(dir);
  if (files.length === 0) return result;

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const lock = await client.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock($1) AS locked',
      [INDEXES_LOCK],
    );
    if (!lock.rows[0].locked) {
      log.info({ msg: 'index step skipped', reason: 'another instance holds the lock' });
      return { ...result, skipped: true };
    }
    for (const file of files) {
      const statement = statementOf(file.sql);
      const match = INDEX_STATEMENT.exec(statement);
      if (!match) {
        result.failed.push(file.name);
        log.error({
          msg: 'index file rejected',
          file: file.name,
          reason: 'expected one CREATE INDEX CONCURRENTLY IF NOT EXISTS statement',
        });
        continue;
      }
      const name = match[1];
      try {
        const invalid = await client.query(
          `SELECT 1 FROM pg_index i
             JOIN pg_class c ON c.oid = i.indexrelid
             JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE c.relname = $1 AND n.nspname = current_schema() AND NOT i.indisvalid`,
          [name],
        );
        if (invalid.rowCount) {
          log.warn({ msg: 'invalid index dropped', name });
          await client.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
        }
        const started = performance.now();
        await client.query(statement);
        result.ensured.push(name);
        log.info({ msg: 'index ready', name, ms: Math.round(performance.now() - started) });
      } catch (error) {
        result.failed.push(file.name);
        log.error({
          msg: 'index failed',
          file: file.name,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }
  } finally {
    await client.end();
  }
  log.info({ msg: 'index step finished', ensured: result.ensured, failed: result.failed });
  return result;
}
