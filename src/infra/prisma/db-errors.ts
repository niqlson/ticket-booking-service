import { Prisma } from '../../generated/prisma/client.js';

// What Prisma's pg adapter puts in `meta.driverAdapterError.cause`: the PostgreSQL code (when the
// server answered) or a `kind` (when it did not).
interface AdapterCause {
  originalCode?: unknown;
  originalMessage?: unknown;
  kind?: unknown;
}

function adapterCause(error: Prisma.PrismaClientKnownRequestError): AdapterCause {
  const meta = error.meta as { driverAdapterError?: { cause?: AdapterCause } } | undefined;
  return meta?.driverAdapterError?.cause ?? {};
}

/** The PostgreSQL SQLSTATE behind a Prisma error, if the server sent one. */
export function sqlState(error: unknown): string | undefined {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return undefined;
  const { originalCode } = adapterCause(error);
  return typeof originalCode === 'string' ? originalCode : undefined;
}

/** 23505 unique_violation (Prisma reports it as P2002 for model queries, P2010 for raw ones). */
export function isUniqueViolation(error: unknown): boolean {
  return (
    (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') ||
    sqlState(error) === '23505'
  );
}

/** 40001 serialization_failure and 40P01 deadlock_detected: the transaction can run again. */
export function isRetryable(error: unknown): boolean {
  const state = sqlState(error);
  return (
    state === '40001' ||
    state === '40P01' ||
    (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')
  );
}

const UNREACHABLE_KINDS = new Set([
  'DatabaseNotReachable',
  'ConnectionClosed',
  'SocketTimeout',
  'TooManyConnections',
  'ConnectionError',
]);
// Prisma: cannot reach (P1001), timed out (P1002, P1008), connection closed (P1017), pool timeout
// (P2024), transaction timed out (P2028).
const UNAVAILABLE_PRISMA_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2028']);
// PostgreSQL: class 08 connection exception, 53300 too many connections, 57014 query canceled
// (statement timeout), 57P01-57P03 the server is shutting down or not accepting connections.
const UNAVAILABLE_STATES = /^(08.{3}|53300|57014|57P0[123])$/;

// The pg driver can fail outside Prisma's own error types: the socket closes under a running
// query ("Connection terminated unexpectedly") or the pool cannot get a connection in time.
const SOCKET_ERROR_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'EAI_AGAIN',
]);
const SOCKET_ERROR_MESSAGE = /connection terminated|timeout exceeded when trying to connect/i;

function isSocketError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const { code } = error as { code?: unknown };
  return (
    (typeof code === 'string' && SOCKET_ERROR_CODES.has(code)) ||
    SOCKET_ERROR_MESSAGE.test(error.message)
  );
}

// 55000 is a generic code (object_not_in_prerequisite_state), so only this message counts: the
// database was closed to connections (`ALTER DATABASE ... ALLOW_CONNECTIONS false`), as in maintenance.
function isClosedToConnections(cause: AdapterCause): boolean {
  return (
    cause.originalCode === '55000' &&
    typeof cause.originalMessage === 'string' &&
    /not currently accepting connections/i.test(cause.originalMessage)
  );
}

/** The database cannot be reached, dropped the connection or timed out: the caller gets 503. */
export function isUnavailable(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientInitializationError) return true;
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return isSocketError(error);
  const cause = adapterCause(error);
  const { kind, originalCode } = cause;
  return (
    isClosedToConnections(cause) ||
    UNAVAILABLE_PRISMA_CODES.has(error.code) ||
    (typeof kind === 'string' && UNREACHABLE_KINDS.has(kind)) ||
    (typeof originalCode === 'string' && UNAVAILABLE_STATES.test(originalCode))
  );
}

/** A short code for the log: the SQLSTATE, else the adapter's kind, else Prisma's code, else the class. */
export function errorCode(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const { kind } = adapterCause(error);
    return sqlState(error) ?? (typeof kind === 'string' ? kind : error.code);
  }
  if (!(error instanceof Error)) return 'UNKNOWN';
  const { code } = error as { code?: unknown };
  return typeof code === 'string' ? code : error.name;
}
