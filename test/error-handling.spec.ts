import { BadRequestException, Controller, Get, UseGuards } from '@nestjs/common';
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

  beforeAll(async () => {
    app = await createTestApp({
      imports: [ContextModule, LoggingModule],
      controllers: [ProbeController],
      providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
    });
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
    expect(res.json<{ error: { code: string } }>().error.code).toBe('INTERNAL_ERROR');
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

  // AC6: the process id is a valid incoming X-Request-Id or generated, and is returned.
  it('uses a valid X-Request-Id, replaces an invalid one, generates one when absent', async () => {
    const id = '7b1f5a0e-3c1d-4f43-9d52-0a6f4c1d2e3f';
    const own = await app.inject({
      method: 'GET',
      url: '/probe/seat-taken',
      headers: { 'x-request-id': id },
    });
    const invalid = await app.inject({
      method: 'GET',
      url: '/probe/seat-taken',
      headers: { 'x-request-id': 'not-a-uuid' },
    });
    const none = await app.inject({ method: 'GET', url: '/probe/seat-taken' });

    expect(own.headers['x-request-id']).toBe(id);
    expect(invalid.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(invalid.headers['x-request-id']).not.toBe('not-a-uuid');
    expect(none.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(none.headers['x-request-id']).not.toBe(invalid.headers['x-request-id']);
  });
});
