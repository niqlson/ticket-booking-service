import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  UseGuards,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AllExceptionsFilter } from '../src/common/errors/all-exceptions.filter.js';
import {
  HoldExpiredError,
  InvalidStateError,
  NotFoundError,
  NotOwnerError,
  SeatTakenError,
} from '../src/common/errors/domain.errors.js';
import { ContextModule } from '../src/infra/context/context.module.js';
import { UserRequiredGuard } from '../src/infra/context/user-required.guard.js';
import { LoggingModule } from '../src/infra/logging/logging.module.js';
import { createTestApp } from './helpers/create-app.js';
import { LogCapture } from './helpers/log-capture.js';

@Controller('probe')
class ProbeController {
  @Get('not-owner')
  notOwner(): never {
    throw new NotOwnerError();
  }
  @Get('not-found')
  notFound(): never {
    throw new NotFoundError('Booking');
  }
  @Get('seat-taken')
  seatTaken(): never {
    throw new SeatTakenError();
  }
  @Get('invalid-state')
  invalidState(): never {
    throw new InvalidStateError('wrong state');
  }
  @Get('hold-expired')
  holdExpired(): never {
    throw new HoldExpiredError();
  }
  @Get('bad-request')
  badRequest(): never {
    throw new BadRequestException('bad input');
  }
  @Get('forbidden')
  forbidden(): never {
    throw new ForbiddenException('not for you');
  }
  @Get('boom')
  boom(): never {
    throw new Error('secret internal detail');
  }
  @Get('guarded')
  @UseGuards(UserRequiredGuard)
  guarded(): { ok: true } {
    return { ok: true };
  }
}

describe('global exception filter and request context', () => {
  let app: NestFastifyApplication;
  const logs = new LogCapture();

  beforeAll(async () => {
    app = await createTestApp(
      {
        imports: [ContextModule, LoggingModule],
        controllers: [ProbeController],
        providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
      },
      (builder) => builder,
      logs,
    );
  });

  beforeEach(() => {
    logs.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  // AC2, AC7: one filter maps every error to its status and code, with the processId in the body.
  it.each([
    ['not-owner', 403, 'NOT_OWNER'],
    ['not-found', 404, 'NOT_FOUND'],
    ['seat-taken', 409, 'SEAT_TAKEN'],
    ['invalid-state', 409, 'INVALID_STATE'],
    ['hold-expired', 409, 'HOLD_EXPIRED'],
    ['bad-request', 400, 'BAD_REQUEST'],
    ['missing-route', 404, 'NOT_FOUND'],
  ])('maps /probe/%s to %i %s', async (path, status, code) => {
    const res = await app.inject({ method: 'GET', url: `/probe/${path}` });

    expect(res.statusCode).toBe(status);
    const body = res.json<{ error: { code: string }; processId: string }>();
    expect(body.error.code).toBe(code);
    expect(body.processId).toBe(res.headers['x-request-id']);
  });

  // AC2: an unknown error is a 500 and does not leak its message.
  it('maps an unexpected error to 500 without its message', async () => {
    const res = await app.inject({ method: 'GET', url: '/probe/boom' });

    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('secret internal detail');
    expect(res.json<{ error: { code: string; message: string } }>().error).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
  });

  // Any other HTTP error keeps its own status and gets the generic HTTP_ERROR code.
  it('maps an HTTP error that is not 400 or 404 to its status with the code HTTP_ERROR', async () => {
    const res = await app.inject({ method: 'GET', url: '/probe/forbidden' });

    expect(res.statusCode).toBe(403);
    expect(res.json<{ error: { code: string; message: string } }>().error).toEqual({
      code: 'HTTP_ERROR',
      message: 'not for you',
    });
  });

  // The log level is how an operator tells a server failure from a refused request.
  it('logs a 500 as an error with its status, code and processId', async () => {
    const res = await app.inject({ method: 'GET', url: '/probe/boom' });

    const line = logs.lines().find((l) => l.msg === 'request failed');
    expect(line).toMatchObject({
      level: 50,
      status: 500,
      code: 'INTERNAL_ERROR',
      processId: res.headers['x-request-id'],
    });
    expect(logs.lines().some((l) => l.msg === 'request refused')).toBe(false);
  });

  it.each([
    ['seat-taken', 409, 'SEAT_TAKEN'],
    ['forbidden', 403, 'HTTP_ERROR'],
  ])('logs a refused request (%s) as a warning with the reason', async (path, status, code) => {
    await app.inject({ method: 'GET', url: `/probe/${path}` });

    const line = logs.lines().find((l) => l.msg === 'request refused');
    expect(line).toMatchObject({ level: 40, status, code });
    expect(typeof line?.reason).toBe('string');
    expect(logs.lines().some((l) => l.msg === 'request failed')).toBe(false);
  });

  // AC2: a request without X-User-Id is refused with 401 USER_REQUIRED.
  it('refuses a guarded route without X-User-Id and accepts it with one', async () => {
    const refused = await app.inject({ method: 'GET', url: '/probe/guarded' });
    const blank = await app.inject({
      method: 'GET',
      url: '/probe/guarded',
      headers: { 'x-user-id': '  ' },
    });
    const accepted = await app.inject({
      method: 'GET',
      url: '/probe/guarded',
      headers: { 'x-user-id': 'alice' },
    });

    expect(refused.statusCode).toBe(401);
    expect(refused.json<{ error: { code: string } }>().error.code).toBe('USER_REQUIRED');
    expect(blank.statusCode).toBe(401);
    expect(accepted.statusCode).toBe(200);
  });

  // AC6: the processId is generated by the server and returned; the client's id is never used.
  it('generates a processId for every request and ignores the X-Request-Id it is sent', async () => {
    const id = '7b1f5a0e-3c1d-4f43-9d52-0a6f4c1d2e3f';
    const sameId = [1, 2].map(() =>
      app.inject({ method: 'GET', url: '/probe/seat-taken', headers: { 'x-request-id': id } }),
    );
    const [first, second] = await Promise.all(sameId);
    const invalid = await app.inject({
      method: 'GET',
      url: '/probe/seat-taken',
      headers: { 'x-request-id': 'not-a-uuid' },
    });
    const none = await app.inject({ method: 'GET', url: '/probe/seat-taken' });

    const ids = [first, second, invalid, none].map((r) => r.headers['x-request-id']);
    for (const processId of ids) expect(processId).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Set(ids).size).toBe(4);
    expect(ids).not.toContain(id);
    expect(first.json<{ processId: string }>().processId).toBe(ids[0]);
    expect(second.json<{ processId: string }>().processId).toBe(ids[1]);
  });
});
