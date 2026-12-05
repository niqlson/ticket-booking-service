# 06 — Time columns independent of the time zone

## Step goal
Expiry must not depend on the database's time zone. Covers the new AC14 and the Design bullet "Time". Driven by my feedback on the database foundation step.

## My input (verbatim)
> You should make it so expiry doesn't depend on the database's timezone setting. Try using timestamps with time zone for columns related to time.

## AI questions and my answers (verbatim)
None.

## AI result
Spec first, then code, as the spec format requires:
- `d71494a` `docs`: Design bullet "Time" (all time columns `timestamptz`), the environment line (non-UTC database zone and `TZ` in tests) and AC14.
- `bc11035` `docs`: a second spec change after a finding (below): application connections must run in UTC.
- `ccb4df4` `fix(infra)`: `@db.Timestamptz(3)` on every `DateTime` field; the migration `20261204200114_timestamptz`, written by hand from the `prisma migrate diff` output, with `USING "<col>" AT TIME ZONE 'UTC'` on each column; `createPgAdapter` (start-up parameter `timezone=UTC`) used by `PrismaService`, the seed and the test helper; `test/db/time-zone.db.spec.ts`; the test database is set to `America/Los_Angeles` and `jest.db.config.js` sets `TZ=Pacific/Kiritimati`.
- `81e1317` `docs`, and a wording trim of the spec.

Finding that changed the design: `timestamptz` alone was not enough. With the columns converted and a Los Angeles database zone, a `Date` written through Prisma read back 8 hours off, and `now()`-based values were 28,800,005 ms off. The cause is in `@prisma/adapter-pg`: it sends a `Date` as naive UTC text and, for a `timestamptz` it reads, replaces the offset with `+00:00` without converting, so it is correct only when the session zone is UTC. The fix is to start every connection with `timezone=UTC`. This is why the spec now has both parts.

Evidence:
- Red first: with `timestamp` columns the new tests failed (column types, and `now()` values 8 hours off). With only `timestamptz` and no pin, 7 of 19 failed. After both, `npm run test:db` passes 19 tests (the new zone tests plus the earlier ones, now run under the non-UTC zones). `npm run check` exits 0 on `ccb4df4` (62 tests, 0 violations).
- Mutations: removing the UTC pin fails 7 tests; reverting the migration to `timestamp` fails 4.
- Data conversion, checked by hand because the tests always migrate an empty database: on a scratch database with a Los Angeles zone and an old-style row `2027-03-12 19:00:00`, the migration with `USING ... AT TIME ZONE 'UTC'` gives `2027-03-12 19:00:00` UTC; the same SQL without `USING` gives `2027-03-13 03:00:00`. On the development database the two events kept `19:00:00` and `18:30:00` UTC and the columns are now `timestamp with time zone`.

Decisions I made that the spec does not state, to confirm at review:
- I hand-wrote the migration instead of using the Prisma-generated one, because the generated `SET DATA TYPE` reads old values in the migrating session's zone. Its header comment says so and notes that old `created_at` values written by the column default under a non-UTC server cannot be repaired (none exist outside development databases).
- A new migration was added; `20261204194644_init` was not changed, since it was already applied and committed.
- Every Prisma client must be built with `createPgAdapter`; this is written in the coding standards but not enforced by a dependency rule.
- Open, not fixed: `prisma migrate diff` keeps proposing to drop and recreate `bookings_active_seat_key`, before and after this step, because Prisma compares its own predicate text with Postgres's normalized form. A future `prisma migrate dev` would generate that noise; it is a candidate for the audit.
- The spec is now 842 words, above the 800 you asked for; the two time requirements added about 50.

## My feedback (verbatim)
(none yet)
