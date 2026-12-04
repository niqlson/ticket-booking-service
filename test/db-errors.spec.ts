import { isRetryable, isUniqueViolation, isUnavailable } from '../src/infra/prisma/db-errors.js';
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

  it.each(['DatabaseNotReachable', 'ConnectionClosed', 'SocketTimeout', 'TooManyConnections'])(
    'treats adapter kind %s as unavailable',
    (kind) => {
      expect(isUnavailable(adapterKindError(kind))).toBe(true);
    },
  );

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
});
