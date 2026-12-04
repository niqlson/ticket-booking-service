# Lab 2 audit

Three things: the top-3 shortcuts or edge cases, the N+1 on the seat map, and what the service does when the database fails. Findings are as found at commit `80167f4`. The three shortcuts were chosen by the author, who also decided on each.

## Method

| What | Command |
| --- | --- |
| Rule check | `npm run depcruise` (also with a probe file added, then removed) |
| Migration drift | `prisma migrate deploy` on a scratch database, then `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` |
| Query counts | `npm run test:db -- seat-map-queries` (counts the `db query` log lines of one request) |
| Failure behavior | `npm test` (`startup-failure`, `retry`, `db-errors`) and `npm run test:db` (`failures`, `timeouts`) |

## Top-3 shortcuts and edge cases

### 1. "Every Prisma client uses `createPgAdapter`" is a convention, not a check

- **Evidence:** a probe file `src/infra/prisma/probe.ts` with `new PrismaClient({ adapter: new PrismaPg({ connectionString }) })` gives `no dependency violations found` and passes lint. The same file in `src/events/` is reported twice as `prisma-only-in-repositories`, so the gap is `infra/prisma` itself, repositories, tests and scripts. Today six places build a client or adapter, all through `createPgAdapter`: `PrismaService`, `seed.ts`, `pg-adapter.ts` and three test files.
- **Why it matters:** Prisma's pg adapter assumes a UTC session. A client built without `timezone=UTC` in a database or server with another zone reads and writes every time shifted by the offset: in this project a `Date` came back 8 hours off with a Los Angeles database, and `now()` values were 28,800,005 ms off ([`06-timestamptz.md`](../../ai/lab-2/06-timestamptz.md)). That moves `expiresAt` and so decides whether a seat is free. The `time-zone` tests check `PrismaService` only, so a new client would not be tested.
- **Options:** (a) an ESLint `no-restricted-imports` or `no-restricted-syntax` rule for `@prisma/adapter-pg` and `new PrismaPg` everywhere except `pg-adapter.ts`; (b) keep the rule in the coding standards and rely on review; (c) have a test fail if a client's session zone is not UTC.
- **Decision (author):** accepted. The dependency rules already keep Prisma out of the rest of `src/`, so only the database infra folder can create a client without `createPgAdapter`. (The probe shows the gap is a little wider: repositories and tests are outside that rule's reach as well. Nothing changed.)

### 2. Lazy expiry: a `HELD` row stays `HELD` after `expiresAt` until something touches it

- **Evidence:** `test/db/lazy-expiry.db.spec.ts`: a hold is made, the clock moves past 300 s, the seat map shows the seat as available, and `SELECT status FROM bookings` still gives `HELD`. A `GET /bookings/:id` by the owner, or a new hold on the seat, then sets `EXPIRED`.
- **Why it is there:** the spec has no background sweeper (non-goal) and availability is computed from `expiresAt` on read. The hold transaction expires the seat's old rows before it inserts, which is what keeps the partial unique index correct ([ADR 0004](../adr/0004-preventing-double-booking.md)).
- **Cost:** anything that reads the table directly (a report, a script, another service, a person in `psql`) sees stale statuses and counts expired holds as held. Only the API applies the rule "`HELD` and `expiresAt` in the past means free".
- **Options:** (a) accept and document it (done here); (b) a sweeper job that sets `EXPIRED` (a later lab); (c) a database view that computes the status.
- **Decision (author):** accepted. The app is correct because it reads `expiresAt`; only raw SQL sees the old statuses, and a background sweeper is out of scope. Nothing changed.

### 3. `prisma migrate diff` wants to drop and recreate the partial index

- **Evidence:** on a scratch database with the committed migrations applied, `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` prints `DROP INDEX "bookings_active_seat_key"` and then `CREATE UNIQUE INDEX "bookings_active_seat_key" ... WHERE (status IN ('HELD', 'CONFIRMED'))`, although nothing changed. PostgreSQL stores the predicate as `status = ANY (ARRAY['HELD'::"BookingStatus", 'CONFIRMED'::"BookingStatus"])` and Prisma compares it with the text in `schema.prisma`. It was the same before the timestamptz migration.
- **Why it is there:** the index is declared with the `partialIndexes` preview feature (ADR 0002, ADR 0004).
- **Cost:** every future `prisma migrate dev` generates a migration that drops the index that guarantees no double booking and recreates it. Applied unread, it leaves a window with only the row lock; a migration run on a table with data also takes a lock while the index is rebuilt.
- **Options:** (a) review each generated migration and delete that pair (what was done for `timestamptz`, where the migration was written by hand); (b) a check in `npm run check` that fails if a migration drops `bookings_active_seat_key`; (c) wait for a Prisma release that compares predicates after normalizing.
- **Decision (author):** accepted. The committed migrations are fine; the extra drop and recreate lines appear only when a new migration is generated, and they are easy to delete by hand. Nothing changed.

## N+1 on the seat map

- **Where it would appear:** `GET /events/:id/seats` needs the active bookings of every seat. Asking for them seat by seat is one query per seat.
- **How it is avoided:** it never existed in a committed version. `EventsService.listSeats` runs 2 queries (the event, its seats) and `BookingsService.seatMap` runs 1 (`seat_id = ANY(...)` for all the seats). The test `test/db/seat-map-queries.db.spec.ts` counts the `db query` log lines that carry the request's `processId`.
- **Query counts:**

| Version | 10 seats | 200 seats |
| --- | --- | --- |
| Committed (batched) | 3 | 3 |
| Mutant: one booking query per seat | 12 (measured, the test fails with `Expected: 3, Received: 12`) | 202 (2 + N, not run) |

## Behavior on failures

| Situation | What happens | Tested by |
| --- | --- | --- |
| Database down at start-up | `PrismaService` runs `SELECT now()`; `main.ts` logs one `startup failed` line (level 60) and exits with 1 | `startup-failure` (the built `main.js` against a closed port) |
| Database lost in the middle of a request | `503 DB_UNAVAILABLE` with the `processId`; the DB error line carries the same id | `failures` (TCP proxy cut while a hold waits) |
| Database returns | The next request works (the pool opens new connections) | `failures` (closed database reopened, then `200`) |
| Database closed to connections (maintenance, SQLSTATE `55000`) | `503 DB_UNAVAILABLE` | `failures`, `db-errors` |
| Query or connection too slow | Statement timeout 10 s, connection timeout 5 s; both end as `503`, not retried | `timeouts` |
| Lock contention on one seat | Holds on that seat wait for the row lock, one after another; a wait past the statement timeout is cancelled with `57014`, which is a `503` (by the classifier; no test makes a lock wait that long). Other seats are not blocked | `parallel-holds` (the serialization), `db-errors` (the `57014` mapping) |
| Deadlock (`40P01`) or serialization failure (`40001`) | The transaction runs again, up to 3 retries (4 attempts), with backoff; each retry is logged. After the last retry the error is not mapped and the answer is `500` | `retry`, `failures` (a real deadlock, retried once) |
| Unique violation on the partial index | `409 SEAT_TAKEN`, not retried | `seat-taken` |
| Wrong password or another configuration error mid-request | `500` (at start-up any error exits) | not tested |
| `GET /health` while the database is down | `200`: it never queries the database, so it shows the process is alive, not that the service can serve | `health.smoke` (stub `PrismaService`) |

The author accepted these choices: 3 retries means 4 attempts; a statement timeout gives `503` without a retry; a wrong password mid-request gives `500`; database queries are logged at `info` ([`08-failure-handling.md`](../../ai/lab-2/08-failure-handling.md)).
