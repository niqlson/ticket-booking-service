import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../../src/app.module.js';
import { FIXTURE_EVENTS, FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';
import { createTestApp } from '../helpers/create-app.js';
import { LogCapture } from '../helpers/log-capture.js';
import { createTestDatabase, pointAppAt, type TestDatabase } from '../helpers/test-database.js';

// AC6: on PostgreSQL every log line of a request, the DB lines included, has that request's processId.
describe('logging with the database', () => {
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

  beforeEach(() => {
    logs.clear();
  });

  it('gives every DB line the processId of the request that ran it, for concurrent requests', async () => {
    const requests = [
      ...FIXTURE_SEATS.slice(0, 8).map((seat, i) => ({
        method: 'POST' as const,
        url: '/bookings',
        user: `user-${i}`,
        payload: { seatId: seat.id },
      })),
      ...[0, 1, 2].map(() => ({
        method: 'GET' as const,
        url: `/events/${FIXTURE_EVENTS[0].id}/seats`,
        user: 'reader',
        payload: undefined,
      })),
      {
        method: 'GET' as const,
        url: '/events',
        user: 'reader',
        payload: undefined,
      },
    ];

    const shared = randomUUID(); // every request sends the same X-Request-Id
    const responses = await Promise.all(
      requests.map((r) =>
        app.inject({
          method: r.method,
          url: r.url,
          payload: r.payload,
          headers: { 'x-request-id': shared, 'x-user-id': r.user },
        }),
      ),
    );

    expect(responses.map((r) => r.statusCode)).toEqual(
      requests.map((r) => (r.method === 'POST' ? 201 : 200)),
    );
    const lines = logs.lines();
    const ids = responses.map((r) => r.headers['x-request-id'] as string);
    const sent = new Set(ids);
    expect(sent.size).toBe(requests.length);
    for (const line of lines) expect(sent).toContain(line.processId);
    for (const processId of ids) {
      const own = lines.filter((l) => l.processId === processId);
      const queries = own.filter((l) => l.msg === 'db query');
      expect(queries.length).toBeGreaterThan(0);
      for (const query of queries) {
        expect(query).toMatchObject({ outcome: 'ok' });
        expect(typeof query.userId).toBe('string');
        expect(typeof query.durationMs).toBe('number');
      }
    }
  });

  it('logs the operation and the row count, never the values or the result', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/bookings',
      payload: { seatId: FIXTURE_SEATS[20].id },
      headers: { 'x-user-id': 'secret-user-name' },
    });

    const queries = logs.lines().filter((l) => l.msg === 'db query');
    expect(queries.length).toBeGreaterThanOrEqual(4); // seat lookup, lock, expire, select, insert
    expect(queries.map((l) => l.operation)).toEqual(
      expect.arrayContaining(['$queryRaw', '$executeRaw']),
    );
    expect(queries.at(-1)).toMatchObject({ operation: '$queryRaw', rows: 1 });
    // The user id is on every line through the context; a query adds only these fields.
    for (const query of queries) {
      expect(Object.keys(query).sort()).toEqual(
        [
          'context',
          'durationMs',
          'level',
          'msg',
          'operation',
          'outcome',
          'processId',
          'rows',
          'time',
          'userId',
        ].sort(),
      );
    }
    expect(JSON.stringify(queries)).not.toContain(res.json<{ id: string }>().id);
  });
});
