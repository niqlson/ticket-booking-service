import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp, type LogLine, type RunningApp } from './support/app-process.js';
import { call } from './support/http.js';

const SHA = '0123456789abcdef0123456789abcdef01234567';

async function waitForLog(app: RunningApp, msg: string): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (app.logs().some((line) => line.msg === msg)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No "${msg}" log line within 20 s`);
}

function position(logs: LogLine[], msg: string): number {
  const index = logs.findIndex((line) => line.msg === msg);
  expect(index).toBeGreaterThanOrEqual(0);
  return index;
}

// AC6: the container entry (`dist/start.js`) on an empty database: schema and data migrations
// before the app listens, the index step after it, a failed index does not stop the app, no seed,
// and a second start changes nothing. AC13: the app listens (so /health, Render's health check,
// can pass) only after the migrations.
describe('container start sequence', () => {
  let dir: string;
  let env: Record<string, string>;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'tb-start-'));
    await mkdir(join(dir, 'data'));
    await mkdir(join(dir, 'indexes'));
    await writeFile(join(dir, 'data/0001_touch.sql'), 'UPDATE events SET name = name;');
    await writeFile(
      join(dir, 'indexes/0001_user.sql'),
      'CREATE INDEX CONCURRENTLY IF NOT EXISTS bookings_user_idx ON bookings (user_id);',
    );
    await writeFile(
      join(dir, 'indexes/0002_broken.sql'),
      'CREATE INDEX CONCURRENTLY IF NOT EXISTS ghost_idx ON no_such_table (x);',
    );
    env = {
      DATA_MIGRATIONS_DIR: join(dir, 'data'),
      INDEXES_DIR: join(dir, 'indexes'),
      GIT_SHA: SHA,
    };
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('migrates, listens, then builds indexes; a restart is a no-op', async () => {
    const first = await startApp({ entry: 'dist/start.js', database: 'empty', env });
    try {
      await waitForLog(first, 'index step finished');
      const logs = first.logs();
      const schema = position(logs, 'schema migrations applied');
      const data = position(logs, 'data migrations applied');
      const listening = position(logs, 'app listening');
      const indexes = position(logs, 'index step finished');
      expect(schema).toBeLessThan(data);
      expect(data).toBeLessThan(listening);
      expect(listening).toBeLessThan(indexes);
      expect(logs).toContainEqual(
        expect.objectContaining({ msg: 'data migration applied', name: '0001_touch.sql' }),
      );
      expect(logs).toContainEqual(
        expect.objectContaining({ msg: 'index failed', file: '0002_broken.sql' }),
      );
      expect(logs).toContainEqual(
        expect.objectContaining({ msg: 'index ready', name: 'bookings_user_idx' }),
      );

      // The failed index did not stop the app; no seed was loaded.
      expect((await call(first, 'GET', '/health')).status).toBe(200);
      expect(await call(first, 'GET', '/ready')).toMatchObject({ status: 200 });
      expect((await call(first, 'GET', '/version')).body).toEqual({ sha: SHA });
      const events = await call(first, 'GET', '/events', { userId: 'u' });
      expect(events.status).toBe(200);
      expect(events.body).toEqual([]);
    } finally {
      await first.stop({ keepDatabase: true });
    }

    const second = await startApp({ entry: 'dist/start.js', database: first.database, env });
    try {
      await waitForLog(second, 'index step finished');
      const logs = second.logs();
      expect(logs).toContainEqual(
        expect.objectContaining({
          msg: 'schema migrations applied',
          output: expect.stringContaining('No pending migrations') as string,
        }),
      );
      expect(logs).toContainEqual(
        expect.objectContaining({ msg: 'data migrations applied', count: 0 }),
      );
      expect(logs.some((line) => line.msg === 'data migration applied')).toBe(false);
    } finally {
      await second.stop();
    }
  });

  it('exits non-zero without listening when a data migration fails', async () => {
    await writeFile(join(dir, 'data/0002_broken.sql'), 'UPDATE no_such_table SET x = 1;');
    const started = startApp({ entry: 'dist/start.js', database: 'empty', env });
    await expect(started).rejects.toThrow(/exited with code 1[\s\S]*data migration 0002_broken/);
    await rm(join(dir, 'data/0002_broken.sql'));
  });
});
