// Shared settings of the Lab 5 measurements (docs/lab-5/spec.md). Everything is an environment
// variable with a default, so a run on another machine changes nothing in the code.

const int = (name: string, fallback: number): number => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} must be a whole number`);
  return value;
};

/** The database all measurements run against, apart from the development and the test ones. */
export const PERF_DB = process.env.PERF_DB_NAME ?? 'ticket_booking_perf';
if (!/^[a-z_][a-z0-9_]*$/.test(PERF_DB)) throw new Error('PERF_DB_NAME must be a plain identifier');

const ADMIN_URL =
  process.env.PERF_ADMIN_URL ?? 'postgresql://postgres:postgres@localhost:55432/postgres';

/** Connection string of the server's maintenance database (used to create `PERF_DB`). */
export const adminUrl = (): string => ADMIN_URL;

/** Connection string of `PERF_DB` on the same server. */
export function perfDatabaseUrl(): string {
  const url = new URL(ADMIN_URL);
  url.pathname = `/${PERF_DB}`;
  return url.toString();
}

/** How much data `npm run perf:seed` creates. */
export function seedSizes(): { events: number; seatsPerEvent: number; pastBookings: number } {
  return {
    events: int('PERF_EVENTS', 50),
    seatsPerEvent: int('PERF_SEATS_PER_EVENT', 1000),
    pastBookings: int('PERF_PAST_BOOKINGS', 200_000),
  };
}

/** Prefix of every user id the load scripts use; the runner deletes their bookings between runs. */
export const LOAD_USER_PREFIX = 'load-';
