import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../../src/app.module.js';
import { createTestApp } from '../helpers/create-app.js';
import { TcpProxy } from '../helpers/tcp-proxy.js';
import { createTestDatabase, type TestDatabase } from '../helpers/test-database.js';

// AC7: /ready on the real PrismaService: 200 while PostgreSQL answers, 503 once it is gone.
describe('GET /ready on a real database', () => {
  let db: TestDatabase;
  let proxy: TcpProxy;
  let app: NestFastifyApplication;
  let savedUrl: string | undefined;

  beforeAll(async () => {
    db = await createTestDatabase({ seed: false });
    const target = new URL(db.url);
    proxy = await TcpProxy.start({ host: target.hostname, port: Number(target.port) });
    const proxied = new URL(db.url);
    proxied.hostname = '127.0.0.1';
    proxied.port = String(proxy.port);
    savedUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = proxied.toString();
    app = await createTestApp({ imports: [AppModule] });
  });

  afterAll(async () => {
    process.env.DATABASE_URL = savedUrl;
    await app.close();
    await proxy.cut().catch(() => undefined);
    await db.drop();
  });

  it('answers 200 with the database up, then 503 after the connection is cut', async () => {
    const up = await app.inject({ method: 'GET', url: '/ready' });
    expect(up.statusCode).toBe(200);
    expect(up.json()).toEqual({ status: 'ready' });

    await proxy.cut();
    const down = await app.inject({ method: 'GET', url: '/ready' });
    expect(down.statusCode).toBe(503);
    expect(down.json()).toEqual({ status: 'not ready' });

    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
  });
});
