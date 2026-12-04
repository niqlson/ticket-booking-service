import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module.js';
import type { Booking } from '../src/bookings/bookings.types.js';
import { FIXTURE_EVENTS, FIXTURE_SEATS } from '../src/fixtures/events.fixture.js';
import { AppLogger } from '../src/infra/logging/app-logger.js';
import { createPino } from '../src/infra/logging/logger.js';
import { withInMemoryRepositories } from './fakes/in-memory.js';
import { createTestApp } from './helpers/create-app.js';
import { LogCapture } from './helpers/log-capture.js';

describe('request logging', () => {
  const logs = new LogCapture();
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ imports: [AppModule] }, withInMemoryRepositories, logs);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    logs.clear();
  });

  // AC6: every log line written while a request is handled has that request's processId, and
  // requests that send the same X-Request-Id still get their own.
  it('gives every line of concurrent requests its own processId, even with one shared X-Request-Id', async () => {
    const shared = randomUUID();
    const holds = FIXTURE_SEATS.slice(0, 6).map((seat, i) => ({
      user: `user-${i}`,
      seatId: seat.id,
    }));
    const others = [
      { url: `/events/${FIXTURE_EVENTS[0].id}/seats`, user: 'reader' },
      { url: '/events', user: 'reader' },
      { url: '/no/such/route', user: 'reader' },
      { url: '/events', user: undefined }, // 401
    ];

    const [heldResponses, otherResponses] = await Promise.all([
      Promise.all(
        holds.map((h) =>
          app.inject({
            method: 'POST',
            url: '/bookings',
            payload: { seatId: h.seatId },
            headers: { 'x-request-id': shared, 'x-user-id': h.user },
          }),
        ),
      ),
      Promise.all(
        others.map((o) =>
          app.inject({
            method: 'GET',
            url: o.url,
            headers: {
              'x-request-id': shared,
              ...(o.user === undefined ? {} : { 'x-user-id': o.user }),
            },
          }),
        ),
      ),
    ]);

    const responses = [...heldResponses, ...otherResponses];
    const sent = new Set(responses.map((r) => r.headers['x-request-id'] as string));
    expect(sent.size).toBe(responses.length);
    expect(sent).not.toContain(shared);
    const lines = logs.lines();
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(sent).toContain(line.processId);
    }
    for (const id of sent) {
      const own = lines.filter((l) => l.processId === id);
      expect(own.filter((l) => l.msg === 'request received')).toHaveLength(1);
      expect(own.filter((l) => l.msg === 'request completed')).toHaveLength(1);
      // The client's value is logged apart from the id.
      expect(own.find((l) => l.msg === 'request received')).toMatchObject({
        clientRequestId: shared,
      });
    }
    // The business line of each hold is tied to that request and to the booking it created.
    holds.forEach((h, i) => {
      expect(heldResponses[i].statusCode).toBe(201);
      const processId = heldResponses[i].headers['x-request-id'];
      const held = lines.find((l) => l.msg === 'seat held' && l.processId === processId);
      expect(held).toMatchObject({
        bookingId: heldResponses[i].json<Booking>().id,
        userId: h.user,
      });
    });
    // Refused requests log their code under their own processId.
    const refused = lines.filter((l) => l.msg === 'request refused');
    expect(refused.map((l) => l.code).sort()).toEqual(['NOT_FOUND', 'USER_REQUIRED']);
    expect(otherResponses.map((r) => r.statusCode)).toEqual([200, 200, 404, 401]);
  });

  it('truncates a very long client X-Request-Id in the log', async () => {
    await app.inject({
      method: 'GET',
      url: '/events',
      headers: { 'x-user-id': 'a', 'x-request-id': 'x'.repeat(5000) },
    });

    const received = logs.lines().find((l) => l.msg === 'request received');
    expect(String(received?.clientRequestId)).toHaveLength(128);
  });

  it('logs the processId of a request that has no X-Request-Id, and returns it', async () => {
    const res = await app.inject({ method: 'GET', url: '/events', headers: { 'x-user-id': 'a' } });

    const id = res.headers['x-request-id'];
    expect(logs.lines().every((l) => l.processId === id)).toBe(true);
    expect(logs.lines().map((l) => l.msg)).toEqual(['request received', 'request completed']);
    expect(logs.lines()[0]).not.toHaveProperty('clientRequestId');
  });

  it('logs a malformed JSON body under the request processId', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/bookings',
      payload: '{not json',
      headers: { 'content-type': 'application/json', 'x-user-id': 'a' },
    });

    expect(res.statusCode).toBe(400);
    const lines = logs.lines();
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.processId === res.headers['x-request-id'])).toBe(true);
  });
});

describe('AppLogger', () => {
  const logs = new LogCapture();
  const logger = new AppLogger(createPino(logs.stream, 'debug'));

  beforeEach(() => {
    logs.clear();
  });

  it('writes Nest-style calls as JSON with the context', () => {
    logger.log('hello', 'SomeContext');
    logger.error('failed', 'the stack', 'SomeContext');
    logger.warn({ msg: 'careful', seatId: 's1' });
    logger.error(new Error('boom'));

    const [info, error, warn, fromError] = logs.lines();
    expect(info).toMatchObject({ level: 30, msg: 'hello', context: 'SomeContext' });
    expect(error).toMatchObject({ level: 50, msg: 'failed', stack: 'the stack' });
    expect(error.context).toBe('SomeContext');
    expect(warn).toMatchObject({ level: 40, msg: 'careful', seatId: 's1' });
    expect(fromError).toMatchObject({ level: 50, msg: 'boom' });
    expect(String(fromError.stack)).toContain('boom');
  });

  it('writes lines outside a request without a processId', () => {
    logger.log('starting');

    expect(logs.lines()[0].processId).toBeUndefined();
  });
});
