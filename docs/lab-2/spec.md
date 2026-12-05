# Lab 2 spec: working application, prototype then database

## Goal
Implement F1–F5 behind an HTTP API, first in memory, then on PostgreSQL. Two users never get the same seat and every log line traces back to one request. Done when `npm run check` passes and the database tests pass, including 20 parallel holds on one seat giving one success.

## Scenarios
F1–F5 from [Lab 1](../lab-1/spec.md); `X-User-Id` required everywhere. Confirm means paid: no payment step.

## Design
- **API:** `GET /events`; `GET /events/:eventId/seats` (`{id, label, available}`); `POST /bookings {seatId}` (`201`, `HELD`); `POST /bookings/:id/confirm`; `POST /bookings/:id/cancel`; `GET /bookings/:id`. Events and seats come from one fixture (prototype data and DB seed). Validation: Nest pipes, small hand checks.
- **Prototype first:** in-memory repositories over the fixture, same interfaces. Then Prisma repositories replace them; the in-memory ones survive only as test fakes. SQL (`$queryRaw` tagged templates) and transactions live only in repositories.
- **Context:** an `AsyncLocalStorage` store (`processId`, `userId`) set by a Fastify `onRequest` hook, no ids passed as parameters. `processId` is always generated; a client `X-Request-Id` is never trusted as an id, only logged as `clientRequestId`.
- **Logging:** pino JSON lines; a mixin adds `processId` and `userId` to every line, Nest's logs included. A Prisma client extension logs each DB operation and outcome.
- **Errors:** one global exception filter; services throw typed domain errors. Body `{"error":{"code","message"},"processId"}`: `400`, `401 USER_REQUIRED`, `403 NOT_OWNER`, `404`, `409 SEAT_TAKEN | INVALID_STATE | HOLD_EXPIRED`, `503 DB_UNAVAILABLE`, `500`.
- **Hold:** one transaction: lock the seat row (`SELECT … FOR UPDATE`), expire the seat's old `HELD` rows, return the caller's own active hold if any, else insert `HELD` with `expiresAt = now + HOLD_TTL_SECONDS` (default 300). Confirm and cancel are one conditional `UPDATE` each.
- **Schema:** `events(id, name, starts_at)`, `seats(id, event_id, label)`, `bookings(id, seat_id, user_id, status, expires_at, created_at, updated_at)`; status `HELD | CONFIRMED | CANCELLED | EXPIRED`; time columns `timestamptz`; a partial unique index on `bookings(seat_id)` where `status IN ('HELD','CONFIRMED')` keeps one active booking per seat.
- **Time:** every connection runs in UTC (Prisma's pg adapter assumes UTC), so with `timestamptz` columns expiry ignores the database and process time zone.
- **Safety net:** that index is declared in `schema.prisma` (`partialIndexes` preview, ADR 0002) and a committed migration. A violation (`23505`) becomes `SeatTaken`, mapped to `409`, not retried.
- **Failures:** transactions retry 3 times on `40001` and `40P01`; an unreachable or timed-out DB gives `503`, no retry. `PrismaService` runs `SELECT now()` on bootstrap; the process exits on failure. `/health` never queries it; only the smoke test boots without a DB, with a stub `PrismaService`.

## Acceptance criteria
- [x] **AC1** Prototype: a Jest test with no database drives F1–F5 over HTTP on in-memory repositories (committed before the Prisma step); the same scenarios pass on Postgres in `npm run test:db`.
- [x] **AC2** Each error above is returned for its case, with `processId`.
- [x] **AC3** 20 parallel `POST /bookings` for one seat, each with a different `X-User-Id` (same user: AC5), give one `201`, 19 `409`, one active row (`npm run test:db`).
- [x] **AC4** A direct `INSERT` of a second `HELD` or `CONFIRMED` row for a seat is rejected by the index; a hold after the previous one expired succeeds and the old row ends `EXPIRED`.
- [x] **AC5** Idempotent without a new column or table: re-hold of your own active hold, re-confirm of `CONFIRMED`, re-cancel of `CANCELLED` return `200`, same booking, no row changed.
- [x] **AC6** Every log line of a request, DB lines included, has its `processId`; concurrent requests never share one, even if they send the same `X-Request-Id`; the response `X-Request-Id` is the `processId`.
- [x] **AC7** One exception filter maps all errors; `grep` finds no `try`/`catch` in controllers or services; infra and repositories catch an error only to log, translate or retry it, and otherwise rethrow it.
- [x] **AC8** DB down at startup: non-zero exit, failure logged. DB lost mid-request: `503 DB_UNAVAILABLE`. A fake throwing `40001` twice then succeeding is retried. The smoke test (stub `PrismaService`, no DB) gets `/health` `200`.
- [x] **AC9** `GET /events/:id/seats` runs the same number of queries for 10 and for 200 seats.
- [x] **AC10** dependency-cruiser fires each rule on fixture files that break it. `module-boundary` covers every folder under `src/`, not a hard-coded list.
- [x] **AC11** `npm run check` exits 0 with no database; `npm run test:db` exits 0 after `docker compose up -d`.
- [x] **AC12** ADRs for PostgreSQL, context passing and double-booking prevention; `ARCHITECTURE.md` and `README.md` updated; `docs/lab-2/audit.md`: top-3 shortcuts or edge cases, the N+1 (where, fix, query counts), behavior on failures.
- [x] **AC13** A real unique violation on the partial index becomes `409 SEAT_TAKEN`, with no test-only lock bypass in production: a `test:db` test calls the repository insert on a seat with an active booking and expects `SeatTaken`; a unit test with a fake repository throwing it asserts the `409`.
- [x] **AC14** All time columns are `timestamptz`. With a non-UTC database zone and `TZ`: sessions run in UTC, a JS `Date` reads back identically, a `now()` default is the real time, and `expires_at > now()` agrees in every session zone (`npm run test:db`).

## Non-goals
Authentication, a background expiry sweeper, creating events or seats through the API, pagination, CI (later labs).
