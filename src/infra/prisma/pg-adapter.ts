import { PrismaPg } from '@prisma/adapter-pg';

/**
 * The Prisma adapter for pg reads and writes times as UTC: it sends a Date as naive UTC text and
 * replaces the offset of a timestamptz it reads with +00:00 without converting. That is only right
 * when the session runs in UTC, so every connection is started with `timezone=UTC` (a start-up
 * parameter, so it also holds for pooled and reconnected sessions) whatever the server or
 * database zone is.
 */
export function createPgAdapter(connectionString: string | undefined): PrismaPg {
  return new PrismaPg({ connectionString, options: '-c timezone=UTC' });
}
