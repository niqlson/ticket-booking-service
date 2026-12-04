# Lab 2 spec: working application, prototype then database

## Goal
Implement F1–F5 behind an HTTP API, first on static data (in-memory), then on real PostgreSQL. Two users never end up with the same seat, and every log line traces back to one request. Done when `npm run check` passes and the database tests show 20 parallel holds on one seat give exactly one success.

## Scenarios
Same F1–F5 as [Lab 1](../lab-1/spec.md); `X-User-Id` is required on every endpoint. Confirm means paid: no payment step, no mock payment.

## Design
- **API:** `GET /events`; `GET /events/:eventId/seats` (`{id, label, available}` per seat); `POST /bookings {seatId}` (`201`, `HELD`); `POST /bookings/:id/confirm`; `POST /bookings/:id/cancel`; `GET /bookings/:id` (own booking). Events and seats come from one fixture file (prototype data and DB seed). Validation: Nest built-in pipes plus small hand checks, no new library.
- **Prototype first:** step 1 in-memory repositories over the fixture, behind the same interfaces, all endpoints working. Step 2 Prisma repositories replace them; the in-memory ones survive only as test fakes in `test/`.
- **Layers:** controllers know HTTP; services know business operations; SQL (`$queryRaw` tagged templates) and transactions live only in repositories.
- **Context:** one `AsyncLocalStorage` store (`processId`, `userId`) set by a Fastify `onRequest` hook; no ids passed as parameters. `processId` is the incoming `X-Request-Id` if it is a valid UUID, otherwise generated; it is echoed in the `X-Request-Id` response header and in error bodies.
- **Logging:** pino JSON lines, a mixin adds `processId` and `userId` to every line, Nest's logs go through it. A Prisma client extension logs each DB operation (model, operation, duration, outcome; no row data).
- **Errors:** one global exception filter. Services throw typed domain errors; the filter returns `{"error":{"code","message"},"processId"}`: `400`, `401 USER_REQUIRED`, `403 NOT_OWNER`, `404`, `409 SEAT_TAKEN | INVALID_STATE | HOLD_EXPIRED`, `503 DB_UNAVAILABLE`, `500`.
- **Hold:** one transaction: lock the seat row (`SELECT … FOR UPDATE`), set this seat's expired `HELD` rows to `EXPIRED`, return the caller's own active hold if there is one, else insert `HELD` with `expiresAt = now + HOLD_TTL_SECONDS` (default 300). Confirm and cancel are one conditional `UPDATE` each. Seat map: constant number of queries (seats, then active bookings by `seat_id IN`).
- **Safety net:** partial unique index on `bookings(seat_id)` where `status IN ('HELD','CONFIRMED')`, declared in `schema.prisma` (Prisma `partialIndexes` preview, see ADR 0002), shipped in a committed migration.
- **Idempotency (no new table or column):** re-holding your own active hold, re-confirming your `CONFIRMED` booking, re-cancelling your `CANCELLED` booking all return `200` with the existing booking.
- **Failures:** the transaction is retried up to 3 times with backoff on `40001` and `40P01`; an unreachable or timed-out DB gives `503` with no retry. A unique violation on the partial index (`23505`) is mapped to `409 SEAT_TAKEN`, not `500`, and is not retried. `PrismaService` runs `SELECT now()` on bootstrap and the process exits on failure, so the real app never runs without a DB. `/health` never queries the DB; only the smoke test boots the app without one, with a stub `PrismaService`.
- **Environment:** `docker-compose.yml` with Postgres 17 on host port `55432`; `prisma db seed` loads the fixture; DB tests create and drop a throwaway database per run.

## Acceptance criteria
- [ ] **AC1** Prototype: with no database, a Jest test drives F1–F5 through the HTTP API on in-memory repositories (committed before the Prisma step); the same scenarios pass against Postgres in `npm run test:db`.
- [ ] **AC2** Error cases return the codes above: missing header `401`; foreign booking `403`; unknown or malformed id `404`/`400`; taken seat, wrong state, expired confirm `409`; the response body has `processId`.
- [ ] **AC3** 20 parallel `POST /bookings` for one seat, each with a different `X-User-Id` (the same user would get an idempotent `200`, AC5), give exactly one `201` and 19 `409`, and one active booking row (`npm run test:db`).
- [ ] **AC4** A direct `INSERT` of a second `HELD` or `CONFIRMED` row for a seat is rejected by the index; a hold on a seat whose previous hold expired succeeds and the old row ends `EXPIRED`.
- [ ] **AC5** Idempotent repeats (hold, confirm, cancel) return `200` with the same booking and change no row beyond the first call.
- [ ] **AC6** Every log line of a request, including DB operation lines, has that request's `processId`; two concurrent requests never share one; the response has `X-Request-Id`.
- [ ] **AC7** One exception filter maps all errors; `grep` finds no `try`/`catch` in controllers or services.
- [ ] **AC8** DB down at startup: the process exits non-zero with the failure logged. DB lost mid-request: `503 DB_UNAVAILABLE`. A fake throwing `40001` twice then succeeding is retried. The smoke test (stub `PrismaService`, no DB) still gets `/health` `200`.
- [ ] **AC9** `GET /events/:id/seats` runs the same number of queries for 10 and for 200 seats (counted from the DB log lines).
- [ ] **AC10** A test runs dependency-cruiser on fixture files that break the rules (controller → repository, Prisma in a service, cross-module repository import); each rule fires. `module-boundary` covers every folder under `src/`, not a hard-coded list.
- [ ] **AC11** `npm run check` exits 0 with no database; `docker compose up -d`, then `npm run test:db`, exits 0.
- [ ] **AC12** ADRs for PostgreSQL, for context passing (`AsyncLocalStorage`) and for double-booking prevention (row lock plus index); `ARCHITECTURE.md` and `README.md` updated; `docs/lab-2/audit.md` has the top-3 shortcuts or edge cases, the N+1 (where it appeared, how fixed, query counts) and behavior on failures.
- [ ] **AC13** When a hold's insert violates the partial unique index, `POST /bookings` returns `409 SEAT_TAKEN`, not `500`: a `test:db` test forces the violation by inserting past the lock, and a unit test with a fake repository throwing the unique-violation error asserts the same mapping.

## Non-goals
Authentication, payments, a background expiry sweeper, events or seats created through the API, pagination (later labs); CI pipeline (later lab). `DEFENSE.md` is written by the author.
