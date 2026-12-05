import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module.js';
import { HealthRepository } from '../src/health/health.repository.js';
import { withStubPrisma } from './fakes/stub-prisma.service.js';
import { createTestApp } from './helpers/create-app.js';

/** Stands in for the database: `ping` succeeds or fails as the test sets it. */
class FakeHealthRepository extends HealthRepository {
  up = true;
  calls = 0;
  ping(): Promise<void> {
    this.calls += 1;
    return this.up ? Promise.resolve() : Promise.reject(new Error('database down'));
  }
}

// AC7: /version reports the baked SHA, /ready follows the database, /health never touches it.
describe('GET /version, /ready and /health', () => {
  let app: NestFastifyApplication;
  const repository = new FakeHealthRepository();
  const savedSha = process.env.GIT_SHA;

  beforeAll(async () => {
    app = await createTestApp({ imports: [AppModule] }, (builder) =>
      withStubPrisma(builder).overrideProvider(HealthRepository).useValue(repository),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(() => {
    if (savedSha === undefined) delete process.env.GIT_SHA;
    else process.env.GIT_SHA = savedSha;
    repository.up = true;
    repository.calls = 0;
  });

  it('/version returns the SHA from GIT_SHA', async () => {
    process.env.GIT_SHA = '0123456789abcdef0123456789abcdef01234567';
    const res = await app.inject({ method: 'GET', url: '/version' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ sha: '0123456789abcdef0123456789abcdef01234567' });
  });

  it.each([
    ['unset', undefined],
    ['empty', ''],
  ])('/version returns "unknown" when GIT_SHA is %s', async (_case, value) => {
    if (value === undefined) delete process.env.GIT_SHA;
    else process.env.GIT_SHA = value;
    const res = await app.inject({ method: 'GET', url: '/version' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ sha: 'unknown' });
  });

  it('/ready returns 200 when the database answers', async () => {
    const res = await app.inject({ method: 'GET', url: '/ready' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ready' });
    expect(repository.calls).toBe(1);
  });

  it('/ready returns 503 when the database does not answer', async () => {
    repository.up = false;
    const res = await app.inject({ method: 'GET', url: '/ready' });

    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'not ready' });
  });

  // AC13: Render's health check stays green during a database outage, so no restart loop.
  it('/health returns 200 with the database down and never pings it', async () => {
    repository.up = false;
    const res = await app.inject({ method: 'GET', url: '/health' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
    expect(repository.calls).toBe(0);
  });
});
