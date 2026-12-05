import { cp, mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { pino } from 'pino';
import { runDataMigrations } from '../../src/infra/migrations/data-migrations.js';
import { createIndexes } from '../../src/infra/migrations/indexes.js';
import {
  runSchemaMigrations,
  withLockTimeout,
} from '../../src/infra/migrations/schema-migrations.js';
import { createTestDatabase, type TestDatabase } from '../helpers/test-database.js';

const silent = pino({ level: 'silent' });

async function tempDir(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'tb-steps-'));
  for (const [name, sql] of Object.entries(files)) await writeFile(join(dir, name), sql);
  return dir;
}

async function tables(db: TestDatabase): Promise<string[]> {
  const rows = await db.prisma.$queryRaw<{ name: string }[]>`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = 'public' ORDER BY table_name`;
  return rows.map((row) => row.name);
}

async function indexValid(db: TestDatabase, name: string): Promise<boolean | null> {
  const rows = await db.prisma.$queryRaw<{ valid: boolean }[]>`
    SELECT i.indisvalid AS valid FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
    WHERE c.relname = ${name}`;
  return rows[0]?.valid ?? null;
}

// AC6: the start-up steps on a real database: schema, data, indexes.
describe('start-up step 1: schema migrations', () => {
  let db: TestDatabase;
  afterEach(async () => db.drop());

  it('migrates an empty database, and a second run changes nothing', async () => {
    db = await createTestDatabase({ migrate: false });
    expect(await tables(db)).toEqual([]);

    await runSchemaMigrations({ databaseUrl: db.url }, silent);
    const after = await tables(db);
    expect(after).toEqual(
      expect.arrayContaining(['events', 'seats', 'bookings', 'data_migrations']),
    );

    await runSchemaMigrations({ databaseUrl: db.url }, silent);
    expect(await tables(db)).toEqual(after);
  });

  it('gives up on a locked table after lock_timeout instead of queueing behind it', async () => {
    db = await createTestDatabase({ seed: false });
    // The committed migrations plus one more that needs an exclusive lock on events.
    const dir = await mkdtemp(join(tmpdir(), 'tb-lock-'));
    await cp('prisma/migrations', join(dir, 'migrations'), { recursive: true });
    await mkdir(join(dir, 'migrations/29990101000000_lock_probe'));
    await writeFile(
      join(dir, 'migrations/29990101000000_lock_probe/migration.sql'),
      'ALTER TABLE "events" ADD COLUMN "probe" INTEGER;\n',
    );
    const config = join(dir, 'prisma.config.mjs');
    await writeFile(
      config,
      `export default { schema: ${JSON.stringify(resolve('prisma/schema.prisma'))}, ` +
        `migrations: { path: ${JSON.stringify(join(dir, 'migrations'))} }, ` +
        `datasource: { url: process.env.DATABASE_URL } };\n`,
    );

    const holder = new pg.Client({ connectionString: db.url });
    await holder.connect();
    await holder.query('BEGIN');
    await holder.query('LOCK TABLE events IN ACCESS EXCLUSIVE MODE');
    const started = Date.now();
    try {
      await expect(
        runSchemaMigrations({ databaseUrl: db.url, configPath: config }, silent),
      ).rejects.toMatchObject({
        cause: { message: expect.stringMatching(/lock timeout/i) as string },
      });
      expect(Date.now() - started).toBeLessThan(20_000);
    } finally {
      await holder.query('ROLLBACK');
      await holder.end();
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('adds lock_timeout to the URL and keeps other options', () => {
    const url = new URL(withLockTimeout('postgresql://u:p@h:5432/db?sslmode=require'));
    expect(url.searchParams.get('options')).toBe('-c lock_timeout=5s');
    expect(url.searchParams.get('sslmode')).toBe('require');
    const both = new URL(withLockTimeout('postgresql://h/db?options=-c%20search_path%3Dx'));
    expect(both.searchParams.get('options')).toBe('-c search_path=x -c lock_timeout=5s');
  });
});

describe('start-up step 2: data migrations', () => {
  let db: TestDatabase;
  beforeEach(async () => {
    db = await createTestDatabase();
  });
  afterEach(async () => db.drop());

  it('applies new files once, in name order, and records each', async () => {
    const dir = await tempDir({
      '0002_rename.sql': `UPDATE events SET name = name || ' (2)';`,
      '0001_rename.sql': `UPDATE events SET name = name || ' (1)';`,
      'README.txt': 'not SQL, ignored',
    });
    expect(await runDataMigrations(db.url, dir, silent)).toEqual([
      '0001_rename.sql',
      '0002_rename.sql',
    ]);
    expect(await runDataMigrations(db.url, dir, silent)).toEqual([]);

    const names = await db.prisma.$queryRaw<{ name: string }[]>`SELECT name FROM events`;
    for (const { name } of names) expect(name).toMatch(/ \(1\) \(2\)$/);
    const recorded = await db.prisma.$queryRaw<{ name: string }[]>`
      SELECT name FROM data_migrations ORDER BY name`;
    expect(recorded.map((r) => r.name)).toEqual(['0001_rename.sql', '0002_rename.sql']);
    await rm(dir, { recursive: true });
  });

  it('rolls back a failing file, does not record it and rejects (the start stops)', async () => {
    const dir = await tempDir({
      '0001_bad.sql': `UPDATE events SET name = 'changed'; SELECT * FROM no_such_table;`,
    });
    await expect(runDataMigrations(db.url, dir, silent)).rejects.toThrow(
      'data migration 0001_bad.sql failed',
    );
    const changed = await db.prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM events WHERE name = 'changed'`;
    expect(changed[0].n).toBe(0);
    const recorded = await db.prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM data_migrations`;
    expect(recorded[0].n).toBe(0);
    await rm(dir, { recursive: true });
  });

  it('does nothing when the folder is missing', async () => {
    expect(await runDataMigrations(db.url, join(tmpdir(), 'tb-none-here'), silent)).toEqual([]);
  });
});

describe('start-up step 4: indexes', () => {
  let db: TestDatabase;
  beforeEach(async () => {
    db = await createTestDatabase({ seed: false });
  });
  afterEach(async () => db.drop());

  it('builds valid indexes, logs a failing file without throwing, and repeats as a no-op', async () => {
    const dir = await tempDir({
      '0001_user.sql':
        '-- bookings by user\nCREATE INDEX CONCURRENTLY IF NOT EXISTS bookings_user_idx ON bookings (user_id);',
      '0002_missing.sql': 'CREATE INDEX CONCURRENTLY IF NOT EXISTS ghost_idx ON no_such_table (x);',
      '0003_blocking.sql': 'CREATE INDEX events_name_idx ON events (name);',
      '0004_name.sql':
        'CREATE INDEX CONCURRENTLY IF NOT EXISTS "events_name_idx" ON events (name);',
    });
    const first = await createIndexes(db.url, dir, silent);
    expect(first).toEqual({
      skipped: false,
      ensured: ['bookings_user_idx', 'events_name_idx'],
      failed: ['0002_missing.sql', '0003_blocking.sql'],
    });
    expect(await indexValid(db, 'bookings_user_idx')).toBe(true);
    expect(await indexValid(db, 'events_name_idx')).toBe(true);

    const second = await createIndexes(db.url, dir, silent);
    expect(second.ensured).toEqual(first.ensured);
    await rm(dir, { recursive: true });
  });

  it('drops an invalid leftover of a failed concurrent build and builds it again', async () => {
    await db.prisma.$executeRawUnsafe('CREATE INDEX bookings_user_idx ON bookings (user_id)');
    await db.prisma.$executeRawUnsafe(
      `UPDATE pg_index SET indisvalid = false
       WHERE indexrelid = 'bookings_user_idx'::regclass`,
    );
    expect(await indexValid(db, 'bookings_user_idx')).toBe(false);

    const dir = await tempDir({
      '0001_user.sql':
        'CREATE INDEX CONCURRENTLY IF NOT EXISTS bookings_user_idx ON bookings (user_id);',
    });
    expect((await createIndexes(db.url, dir, silent)).ensured).toEqual(['bookings_user_idx']);
    expect(await indexValid(db, 'bookings_user_idx')).toBe(true);
    await rm(dir, { recursive: true });
  });

  it('skips the step while another instance holds the lock', async () => {
    const other = new pg.Client({ connectionString: db.url });
    await other.connect();
    await other.query('SELECT pg_advisory_lock(4020002)');
    const dir = await tempDir({
      '0001_user.sql':
        'CREATE INDEX CONCURRENTLY IF NOT EXISTS bookings_user_idx ON bookings (user_id);',
    });
    try {
      expect(await createIndexes(db.url, dir, silent)).toEqual({
        skipped: true,
        ensured: [],
        failed: [],
      });
      expect(await indexValid(db, 'bookings_user_idx')).toBeNull();
    } finally {
      await other.end();
      await rm(dir, { recursive: true });
    }
  });
});
