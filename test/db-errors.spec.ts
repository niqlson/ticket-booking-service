import { Prisma } from '../src/generated/prisma/client.js';
import {
  errorCode,
  isRetryable,
  isUniqueViolation,
  isUnavailable,
  sqlState,
} from '../src/infra/prisma/db-errors.js';
import { adapterKindError, pgError, prismaCodeError } from './helpers/db-error-fakes.js';

describe('classifying database errors', () => {
  it.each(['40001', '40P01'])('retries SQLSTATE %s', (state) => {
    expect(isRetryable(pgError(state))).toBe(true);
    expect(isUnavailable(pgError(state))).toBe(false);
  });

  it('retries Prisma P2034 (write conflict or deadlock)', () => {
    expect(isRetryable(prismaCodeError('P2034'))).toBe(true);
  });

  it.each(['23505', '23503', '42P01', '28P01'])('does not retry or flag SQLSTATE %s', (state) => {
    expect(isRetryable(pgError(state))).toBe(false);
    expect(isUnavailable(pgError(state))).toBe(false);
  });

  it.each(['08006', '08001', '53300', '57014', '57P01', '57P02', '57P03'])(
    'treats SQLSTATE %s as unavailable',
    (state) => {
      expect(isUnavailable(pgError(state))).toBe(true);
      expect(isRetryable(pgError(state))).toBe(false);
    },
  );

  it.each([
    'DatabaseNotReachable',
    'ConnectionClosed',
    'SocketTimeout',
    'TooManyConnections',
    'ConnectionError',
  ])('treats adapter kind %s as unavailable', (kind) => {
    expect(isUnavailable(adapterKindError(kind))).toBe(true);
  });

  it.each(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2028'])(
    'treats Prisma %s as unavailable',
    (code) => {
      expect(isUnavailable(prismaCodeError(code))).toBe(true);
    },
  );

  it('reads a unique violation from a raw query (P2010 + 23505) and from a model query (P2002)', () => {
    expect(isUniqueViolation(pgError('23505'))).toBe(true);
    expect(isUniqueViolation(prismaCodeError('P2002'))).toBe(true);
    expect(isUniqueViolation(pgError('23503'))).toBe(false);
  });

  it('treats a database closed to connections (55000 with that message) as unavailable, no other 55000', () => {
    const closed = pgError('55000', 'database "x" is not currently accepting connections');

    expect(isUnavailable(closed)).toBe(true);
    expect(isUnavailable(pgError('55000', 'some other prerequisite failed'))).toBe(false);
    expect(isUnavailable(pgError('55000'))).toBe(false);
  });

  it.each([
    new Error('Connection terminated unexpectedly'),
    new Error('timeout exceeded when trying to connect'),
    Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }),
    Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
    Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' }),
    Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }),
    Object.assign(new Error('getaddrinfo EAI_AGAIN'), { code: 'EAI_AGAIN' }),
  ])('treats the driver error "$message" as unavailable', (error) => {
    expect(isUnavailable(error)).toBe(true);
    expect(isRetryable(error)).toBe(false);
  });

  it('ignores errors that are not from Prisma', () => {
    for (const fn of [isRetryable, isUnavailable, isUniqueViolation]) {
      expect(fn(new Error('boom'))).toBe(false);
      expect(fn('boom')).toBe(false);
    }
  });

  // A state is matched whole: a longer or prefixed string is another state.
  it.each(['X08006', '08006X', '5701', '570140', '1257P01', '57P011'])(
    'does not treat SQLSTATE %s as unavailable',
    (state) => {
      expect(isUnavailable(pgError(state))).toBe(false);
    },
  );

  it('does not treat a driver error with another code or message as unavailable', () => {
    expect(isUnavailable(Object.assign(new Error('no such file'), { code: 'ENOENT' }))).toBe(false);
    expect(isUnavailable(new Error('syntax error'))).toBe(false);
  });

  it('treats 55000 as closed to connections only with that code and that message', () => {
    const message = 'database "x" is not currently accepting connections';

    expect(isUnavailable(pgError('42000', message))).toBe(false);
    expect(isUnavailable(pgError('55000', 'not-accepting'))).toBe(false);
  });

  it('treats a Prisma initialization error (the database cannot be reached at start) as unavailable', () => {
    expect(isUnavailable(new Prisma.PrismaClientInitializationError('no server', 'test'))).toBe(
      true,
    );
  });

  it('reads no SQLSTATE from a Prisma error without driver details, and does not throw', () => {
    const error = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['seat_id'] },
    });

    expect(sqlState(error)).toBeUndefined();
    expect(isRetryable(error)).toBe(false);
    expect(isUnavailable(error)).toBe(false);
    expect(isUniqueViolation(error)).toBe(true);
  });

  it('ignores a closed-to-connections message that is not a string', () => {
    const message = 'database "x" is not currently accepting connections';
    const error = new Prisma.PrismaClientKnownRequestError('x', {
      code: 'P2010',
      clientVersion: 'test',
      meta: {
        driverAdapterError: { cause: { originalCode: '55000', originalMessage: [message] } },
      },
    });

    expect(isUnavailable(error)).toBe(false);
  });

  it('ignores a SQLSTATE that is not a string', () => {
    const numeric = (code: number) =>
      new Prisma.PrismaClientKnownRequestError('x', {
        code: 'P2010',
        clientVersion: 'test',
        meta: { driverAdapterError: { cause: { originalCode: code } } },
      });

    expect(sqlState(numeric(40001))).toBeUndefined();
    expect(isRetryable(numeric(40001))).toBe(false);
    expect(isUnavailable(numeric(57014))).toBe(false);
  });

  it('takes a SQLSTATE only from a Prisma error, not from another object that looks like one', () => {
    const lookalike = Object.assign(new Error('x'), {
      meta: { driverAdapterError: { cause: { originalCode: '40001' } } },
    });

    expect(sqlState(lookalike)).toBeUndefined();
    expect(isRetryable(lookalike)).toBe(false);
  });

  it('copes with null and undefined thrown as errors', () => {
    for (const value of [null, undefined]) {
      expect(sqlState(value)).toBeUndefined();
      expect(isRetryable(value)).toBe(false);
      expect(isUnavailable(value)).toBe(false);
      expect(isUniqueViolation(value)).toBe(false);
      expect(errorCode(value)).toBe('UNKNOWN');
    }
  });

  describe('errorCode (the short code in the log)', () => {
    it('is the SQLSTATE when the server sent one', () => {
      expect(errorCode(pgError('40001'))).toBe('40001');
    });

    it('is the adapter kind when the server did not answer', () => {
      expect(errorCode(adapterKindError('DatabaseNotReachable'))).toBe('DatabaseNotReachable');
    });

    it('is the Prisma code when there is neither', () => {
      expect(errorCode(prismaCodeError('P2024'))).toBe('P2024');
    });

    it('is the error code of a driver error, else its class name', () => {
      expect(errorCode(Object.assign(new Error('x'), { code: 'ECONNRESET' }))).toBe('ECONNRESET');
      expect(errorCode(new TypeError('x'))).toBe('TypeError');
    });

    it('is UNKNOWN for something that is not an error', () => {
      expect(errorCode('boom')).toBe('UNKNOWN');
    });
  });
});
