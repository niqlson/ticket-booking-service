import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module.js';
import { FIXTURE_EVENTS } from '../src/fixtures/events.fixture.js';
import { withInMemoryRepositories } from './fakes/in-memory.js';
import { createTestApp } from './helpers/create-app.js';

const USER = { 'x-user-id': 'alice' };

describe('GET /events (prototype, static data)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ imports: [AppModule] }, withInMemoryRepositories);
  });

  afterAll(async () => {
    await app.close();
  });

  // AC1: F1, the event list works over HTTP on the static fixture.
  it('lists the fixture events', async () => {
    const res = await app.inject({ method: 'GET', url: '/events', headers: USER });

    expect(res.statusCode).toBe(200);
    expect(res.json<{ id: string; name: string }[]>().map((e) => e.id)).toEqual(
      FIXTURE_EVENTS.map((e) => e.id),
    );
  });

  // AC2: every endpoint needs X-User-Id.
  it('answers 401 USER_REQUIRED without X-User-Id', async () => {
    const res = await app.inject({ method: 'GET', url: '/events' });

    expect(res.statusCode).toBe(401);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('USER_REQUIRED');
  });
});
