import { PrismaClient } from '../../src/generated/prisma/client.js';
import { isRetryable, isUnavailable } from '../../src/infra/prisma/db-errors.js';
import { createPgAdapter } from '../../src/infra/prisma/pg-adapter.js';
import { TcpProxy } from '../helpers/tcp-proxy.js';
import { createTestDatabase, type TestDatabase } from '../helpers/test-database.js';

// AC8: a database that is too slow or does not answer is "unavailable" (503), not a hang.
describe('database timeouts', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase({ seed: false });
  });

  afterAll(async () => {
    await db.drop();
  });

  it('cancels a query that runs past the statement timeout, and reports it as unavailable', async () => {
    const client = new PrismaClient({
      adapter: createPgAdapter(db.url, { statementTimeoutMs: 300 }),
    });

    const error = await client.$queryRaw`SELECT pg_sleep(3)::text`.catch((e: unknown) => e);
    await client.$disconnect();

    expect(isUnavailable(error)).toBe(true);
    expect(isRetryable(error)).toBe(false);
  });

  it('gives up waiting for a connection and reports it as unavailable', async () => {
    const target = new URL(db.url);
    const proxy = await TcpProxy.start({ host: target.hostname, port: Number(target.port) });
    proxy.stall();
    const url = new URL(db.url);
    url.hostname = '127.0.0.1';
    url.port = String(proxy.port);
    const client = new PrismaClient({
      adapter: createPgAdapter(url.toString(), { connectionTimeoutMs: 300 }),
    });

    const error = await client.$queryRaw`SELECT 1`.catch((e: unknown) => e);
    await client.$disconnect();
    await proxy.cut();

    expect(isUnavailable(error)).toBe(true);
  });
});
