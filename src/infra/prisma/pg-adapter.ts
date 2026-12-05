import { PrismaPg } from '@prisma/adapter-pg';

/**
 * The Prisma adapter for pg reads and writes times as UTC: it sends a Date as naive UTC text and
 * replaces the offset of a timestamptz it reads with +00:00 without converting. That is only right
 * when the session runs in UTC, so every connection is started with `timezone=UTC` (a start-up
 * parameter, so it also holds for pooled and reconnected sessions) whatever the server or
 * database zone is.
 *
 * Both timeouts have defaults, so a query or a connection that hangs ends as an error (503) and
 * does not hold a request open for ever.
 */
export interface PgAdapterOptions {
  /** How long a query may run before PostgreSQL cancels it (SQLSTATE 57014). */
  statementTimeoutMs?: number;
  /** How long to wait for a connection before giving up. */
  connectionTimeoutMs?: number;
}

export function createPgAdapter(
  connectionString: string | undefined,
  { statementTimeoutMs = 10_000, connectionTimeoutMs = 5_000 }: PgAdapterOptions = {},
): PrismaPg {
  return new PrismaPg({
    connectionString,
    options: `-c timezone=UTC -c statement_timeout=${statementTimeoutMs}`,
    connectionTimeoutMillis: connectionTimeoutMs,
  });
}
