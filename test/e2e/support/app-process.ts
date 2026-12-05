import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer, connect } from 'node:net';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';

// E2E harness: the built app (`dist/main.js`, or the container entry `dist/start.js`) as a
// separate process, on a free port, over a throwaway database. Tests reach it over HTTP only. This file imports none of the application source: the
// database is made, migrated and seeded through the Prisma CLI and the built seed script.

const run = promisify(execFile);
const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
const ADMIN_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:55432/postgres';

// Neither UTC nor the database's zone: the running app must not depend on either (Lab 2, AC14).
const DB_TIME_ZONE = 'America/Los_Angeles';
const PROCESS_TIME_ZONE = 'Pacific/Kiritimati';

export interface LogLine {
  msg?: string;
  processId?: string;
  userId?: string;
  [key: string]: unknown;
}

export interface Database {
  name: string;
  url: string;
}

export interface RunningApp {
  baseUrl: string;
  port: number;
  database: Database;
  /** Every JSON line the app has written to stdout so far. */
  logs: () => LogLine[];
  /**
   * Stops the process and drops the database (kept with `keepDatabase`). Throws if the port is
   * still open afterwards.
   */
  stop: (options?: { keepDatabase?: boolean }) => Promise<void>;
}

export interface StartOptions {
  holdTtlSeconds?: number;
  /** The built file to run; `dist/main.js` by default. */
  entry?: string;
  /** A new migrated and seeded database (default), a new empty one, or an existing one. */
  database?: 'seeded' | 'empty' | Database;
  env?: Record<string, string>;
}

/** Runs one SQL statement on the server's `postgres` database through the Prisma CLI. */
async function execute(sql: string): Promise<void> {
  const child = run(process.execPath, [prismaCli, 'db', 'execute', '--stdin'], {
    env: { ...process.env, DATABASE_URL: ADMIN_URL },
  });
  child.child.stdin?.end(sql);
  await child;
}

function databaseUrl(name: string): string {
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  return url.toString();
}

/** Drops a database the harness made. */
async function dropDatabase(db: Database): Promise<void> {
  await execute(`DROP DATABASE IF EXISTS "${db.name}" WITH (FORCE)`);
}

async function createDatabase(prepared: boolean): Promise<Database> {
  const name = `tb_e2e_${randomBytes(6).toString('hex')}`;
  const url = databaseUrl(name);
  try {
    await execute(`CREATE DATABASE "${name}"`);
  } catch (error) {
    throw new Error(
      `Cannot create a test database on ${new URL(ADMIN_URL).host}. ` +
        'Start PostgreSQL with "npm run db:up" (or set TEST_DATABASE_URL).',
      { cause: error },
    );
  }
  await execute(`ALTER DATABASE "${name}" SET timezone TO '${DB_TIME_ZONE}'`);
  if (!prepared) return { name, url };
  await run(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url },
  });
  // The built seed script, the one `npm run db:seed` runs.
  await run(process.execPath, ['dist/infra/prisma/seed.js'], {
    env: { ...process.env, DATABASE_URL: url },
  });
  return { name, url };
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function isListening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

async function waitForHealth(baseUrl: string, child: ChildProcess, lines: string[]): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `The app exited with code ${child.exitCode} before it was ready:\n${lines.join('\n')}`,
      );
    }
    try {
      if ((await fetch(`${baseUrl}/health`)).ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`The app did not answer /health within 30 s:\n${lines.join('\n')}`);
}

function exited(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) resolve();
    else child.once('exit', () => resolve());
  });
}

/** Starts the built app over a database. The build must exist (`npm run test:e2e` makes it). */
export async function startApp(options: StartOptions = {}): Promise<RunningApp> {
  const choice = options.database ?? 'seeded';
  const db = typeof choice === 'object' ? choice : await createDatabase(choice === 'seeded');
  const port = await freePort();
  const lines: string[] = [];
  let buffered = '';

  const child = spawn(process.execPath, [options.entry ?? 'dist/main.js'], {
    env: {
      ...process.env,
      DATABASE_URL: db.url,
      PORT: String(port),
      ...(options.holdTtlSeconds === undefined
        ? {}
        : { HOLD_TTL_SECONDS: String(options.holdTtlSeconds) }),
      LOG_LEVEL: 'info',
      TZ: PROCESS_TIME_ZONE,
      ...options.env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const collect = (chunk: Buffer): void => {
    buffered += chunk.toString();
    const parts = buffered.split('\n');
    buffered = parts.pop() ?? '';
    lines.push(...parts.filter((l) => l.length > 0));
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  const baseUrl = `http://127.0.0.1:${port}`;
  const drop = (): Promise<void> => dropDatabase(db);

  try {
    await waitForHealth(baseUrl, child, lines);
  } catch (error) {
    child.kill('SIGKILL');
    await exited(child);
    await drop();
    throw error;
  }

  return {
    baseUrl,
    port,
    database: db,
    logs: () =>
      lines.flatMap((line) => {
        try {
          return [JSON.parse(line) as LogLine];
        } catch {
          return []; // not a JSON line (for example a Node warning)
        }
      }),
    stop: async (stopOptions = {}) => {
      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 5_000);
      await exited(child);
      clearTimeout(timer);
      if (!stopOptions.keepDatabase) await drop();
      if (await isListening(port)) throw new Error(`Port ${port} is still open after stop()`);
    },
  };
}
