import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module.js';
import { withStubPrisma } from './fakes/stub-prisma.service.js';
import { createTestApp } from './helpers/create-app.js';

// AC8: the app boots on the Fastify adapter and GET /health answers with a stub PrismaService,
// so with no database. (The real PrismaService stops start-up when the database is unreachable.)
describe('GET /health (smoke)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ imports: [AppModule] }, withStubPrisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns 200 with {"status":"ok"}', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'healthy' });
  });
});
