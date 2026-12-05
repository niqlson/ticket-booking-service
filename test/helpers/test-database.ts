import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { createPgAdapter } from '../../src/infra/prisma/pg-adapter.js';
import { PrismaService } from '../../src/infra/prisma/prisma.service.js';
import { seedFixture } from '../../src/infra/prisma/seed-fixture.js';

const run = promisify(execFile);
const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');

/**
 * The time zone every throwaway database is set to. It is not UTC on purpose: with a non-UTC
 * server zone, anything that depends on it (a `timestamp` column, a `now()` default) gives wrong
 * instants and a test fails. jest.db.config.js also sets the process `TZ` to a different zone.
 */
export const TEST_DB_TIME_ZONE = 'America/Los_Angeles';

/** Where the tests reach PostgreSQL (the docker-compose one by default), on the `postgres` database. */
export const ADMIN_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:55432/postgres';

const clientFor = (url: string): PrismaClient =>
  new PrismaClient({ adapter: createPgAdapter(url) });

export interface TestDatabase {
  name: string;
  url: string;
  prisma: PrismaClient;
  /** Disconnects and drops the database. */
  drop: () => Promise<void>;
}

/**
 * A throwaway database: created with a random name, the committed migrations applied with
 * `prisma migrate deploy`, the fixture seeded. `drop()` removes it again. With `migrate: false`
 * it stays empty (no tables, no seed).
 */
export async function createTestDatabase(
  options: { seed?: boolean; migrate?: boolean } = {},
): Promise<TestDatabase> {
  const name = `tb_test_${randomBytes(6).toString('hex')}`;
  const admin = clientFor(ADMIN_URL);
  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
  } catch (error) {
    await admin.$disconnect();
    throw new Error(
      `Cannot create a test database on ${new URL(ADMIN_URL).host}. ` +
        'Start PostgreSQL with "npm run db:up" (or set TEST_DATABASE_URL).',
      { cause: error },
    );
  }

  await admin.$executeRawUnsafe(`ALTER DATABASE "${name}" SET timezone TO '${TEST_DB_TIME_ZONE}'`);

  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const databaseUrl = url.toString();
  const prisma = clientFor(databaseUrl);

  const drop = async (): Promise<void> => {
    await prisma.$disconnect();
    await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.$disconnect();
  };

  if (options.migrate === false) return { name, url: databaseUrl, prisma, drop };
  try {
    await run(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      env: { ...process.env, DATABASE_URL: databaseUrl },
    });
    if (options.seed ?? true) await seedFixture(prisma);
  } catch (error) {
    await drop();
    throw error;
  }
  return { name, url: databaseUrl, prisma, drop };
}

/** True if PostgreSQL still has a database with this name. */
export async function databaseExists(name: string): Promise<boolean> {
  const admin = clientFor(ADMIN_URL);
  try {
    const rows = await admin.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM pg_database WHERE datname = ${name}`;
    return rows[0].n > 0;
  } finally {
    await admin.$disconnect();
  }
}

/** Points the app's PrismaService at a test database: it reads DATABASE_URL when it is built. */
export function pointAppAt(db: TestDatabase): void {
  process.env.DATABASE_URL = db.url;
}

/** A PrismaService (as the app builds it) connected to a test database. */
export function prismaServiceFor(url: string): PrismaService {
  process.env.DATABASE_URL = url;
  return new PrismaService();
}
