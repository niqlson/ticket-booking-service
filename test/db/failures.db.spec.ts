import { Logger } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../../src/app.module.js';
import { FIXTURE_EVENTS, FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { createPgAdapter } from '../../src/infra/prisma/pg-adapter.js';
import { createTestApp } from '../helpers/create-app.js';
import { LogCapture } from '../helpers/log-capture.js';
import { TcpProxy } from '../helpers/tcp-proxy.js';
import {
  ADMIN_URL,
  createTestDatabase,
  pointAppAt,
  prismaServiceFor,
  type TestDatabase,
} from '../helpers/test-database.js';

interface ErrorBody {
  error: { code: string };
  processId: string;
}

function proxiedUrl(db: TestDatabase, port: number): string {
  const url = new URL(db.url);
  url.hostname = '127.0.0.1';
  url.port = String(port);
  return url.toString();
}

// AC8: the database is lost while a request waits for it: 503 DB_UNAVAILABLE, not a hang or a 500.
describe('losing the database mid-request', () => {
  let db: TestDatabase;
  let proxy: TcpProxy;
  let app: NestFastifyApplication;
  const logs = new LogCapture();

  beforeAll(async () => {
    db = await createTestDatabase();
    const target = new URL(db.url);
    proxy = await TcpProxy.start({ host: target.hostname, port: Number(target.port) });
    process.env.DATABASE_URL = proxiedUrl(db, proxy.port);
    app = await createTestApp({ imports: [AppModule] }, undefined, logs);
  });

  afterAll(async () => {
    await app.close();
    await proxy.cut().catch(() => undefined);
    await db.drop();
  });

  it('answers 503 DB_UNAVAILABLE with the processId, and the log lines tie together', async () => {
    const ok = await app.inject({ method: 'GET', url: '/events', headers: { 'x-user-id': 'u' } });
    expect(ok.statusCode).toBe(200);
    logs.clear();

    proxy.stall();
    const pending = app.inject({
      method: 'POST',
      url: '/bookings',
      payload: { seatId: FIXTURE_SEATS[0].id },
      headers: { 'x-user-id': 'alice' },
    });
    await new Promise((resolve) => setTimeout(resolve, 300)); // the request is waiting for the database
    await proxy.cut();
    const res = await pending;

    expect(res.statusCode).toBe(503);
    const body = res.json<ErrorBody>();
    expect(body.error.code).toBe('DB_UNAVAILABLE');
    expect(body.processId).toBe(res.headers['x-request-id']);
    const mine = logs.lines().filter((line) => line.processId === body.processId);
    expect(mine.find((l) => l.msg === 'db query' && l.outcome === 'error')).toBeDefined();
    expect(mine.find((l) => l.msg === 'request failed')).toMatchObject({ status: 503 });
  });

  it('keeps answering 503 while the database stays away', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/events/${FIXTURE_EVENTS[0].id}/seats`,
      headers: { 'x-user-id': 'u' },
    });

    expect(res.statusCode).toBe(503);
    expect(res.json<ErrorBody>().error.code).toBe('DB_UNAVAILABLE');
  });

  it('does not leave a hold behind', async () => {
    expect(await db.prisma.booking.count()).toBe(0);
  });
});

// AC8: a real deadlock (40P01) between two transactions is retried, so both finish.
describe('a real deadlock between two transactions', () => {
  let db: TestDatabase;
  const warnings: Record<string, unknown>[] = [];

  beforeAll(async () => {
    db = await createTestDatabase();
    Logger.overrideLogger({
      log: () => undefined,
      error: () => undefined,
      warn: (message: unknown) => warnings.push(message as Record<string, unknown>),
    });
  });

  afterAll(async () => {
    Logger.overrideLogger(false);
    await db.drop();
  });

  it('retries the transaction PostgreSQL aborted, and both complete', async () => {
    pointAppAt(db);
    const prisma = prismaServiceFor(db.url);
    const [a, b] = [FIXTURE_SEATS[0].id, FIXTURE_SEATS[1].id];
    // Both transactions hold their first lock before either asks for the second.
    let locked = 0;
    let release!: () => void;
    const bothLocked = new Promise<void>((resolve) => (release = resolve));
    const arrive = () => {
      if (++locked === 2) release();
    };

    const crossing = (first: string, second: string) =>
      prisma.transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM seats WHERE id = ${first}::uuid FOR UPDATE`;
        arrive();
        await bothLocked;
        await tx.$queryRaw`SELECT id FROM seats WHERE id = ${second}::uuid FOR UPDATE`;
        return 'done';
      });

    const results = await Promise.all([crossing(a, b), crossing(b, a)]);
    await prisma.onModuleDestroy();

    expect(results).toEqual(['done', 'done']);
    const retries = warnings.filter((w) => w.msg === 'db transaction retry');
    expect(retries).toHaveLength(1);
    expect(retries[0]).toMatchObject({ attempt: 1, code: '40P01' });
  }, 30_000);
});

// AC8: a database that is closed to connections (maintenance mode) is "unavailable" too: 503, not 500.
describe('a database closed to connections', () => {
  let db: TestDatabase;
  let app: NestFastifyApplication;
  const logs = new LogCapture();

  beforeAll(async () => {
    db = await createTestDatabase();
    pointAppAt(db);
    app = await createTestApp({ imports: [AppModule] }, undefined, logs);
  });

  afterAll(async () => {
    await app.close();
    await db.drop();
  });

  it('answers 503 DB_UNAVAILABLE, and works again once connections are allowed', async () => {
    const headers = { 'x-user-id': 'u' };
    expect((await app.inject({ method: 'GET', url: '/events', headers })).statusCode).toBe(200);
    const admin = new PrismaClient({ adapter: createPgAdapter(ADMIN_URL) });
    // Close the database to new connections and drop the pooled ones, so the next query reconnects.
    await admin.$executeRawUnsafe(`ALTER DATABASE "${db.name}" WITH ALLOW_CONNECTIONS false`);
    await admin.$queryRaw`SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE datname = ${db.name} AND pid <> pg_backend_pid()`;

    // The first request may only find a dropped pooled connection; the second one must reconnect.
    await app.inject({ method: 'GET', url: '/events', headers });
    logs.clear();
    const refused = await app.inject({ method: 'GET', url: '/events', headers });
    await admin.$executeRawUnsafe(`ALTER DATABASE "${db.name}" WITH ALLOW_CONNECTIONS true`);
    const recovered = await app.inject({ method: 'GET', url: '/events', headers });
    await admin.$disconnect();

    expect(refused.statusCode).toBe(503);
    expect(refused.json<ErrorBody>().error.code).toBe('DB_UNAVAILABLE');
    expect(logs.lines().find((l) => l.msg === 'db query' && l.outcome === 'error')).toMatchObject({
      code: '55000',
    });
    expect(recovered.statusCode).toBe(200);
  });
});
