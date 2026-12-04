# 02 — Prototype on static data

## Step goal
Make F1–F5 work over HTTP on static in-memory data, before any database code. Covers AC1 (prototype half), AC2, AC5, AC7, and the context half of AC6 (the `X-Request-Id` and `processId` in error bodies; pino and DB log lines come in a later step).

## My input (verbatim)
> Approve spec

## AI questions and my answers (verbatim)
None. The step follows the approved spec.

## AI result
Three commits, each passing `npm run check`:
- `c2c90ee` `feat(infra)`: request context (`AsyncLocalStorage`, Fastify `onRequest` hook, `UserRequiredGuard`), `DomainError` subclasses and the one global exception filter, `Clock`. Adds `fastify` as a direct dependency (the filter and hook import its types) and `@nestjs/testing` (tests).
- `f6b1029` `feat(events)`: `GET /events` on a static fixture (2 events, 30 seats each) through controller, service, in-memory repository.
- `e2f00cd` `feat(bookings)`: seat map, hold, confirm, cancel, expiry on read, on an in-memory repository, plus a repository contract suite (`test/helpers/bookings-repository.contract.ts`) that the Prisma repository must also pass.
- Docs: `docs/ARCHITECTURE.md` updated for the new modules.

Evidence: `npm run check` exits 0 on `e2f00cd`: 53 tests, depcruise 0 violations. Each new test was run against mutated code and failed (filter status mapping, request-context hook, events guard and list, owner check). Two mutants survived the API-level tests (hold not expiring old rows, confirm ignoring `expiresAt`) because the service masks them on a single thread; the contract suite now catches both.

Decisions I made that the spec does not state, to confirm at review:
- The request context (`AsyncLocalStorage`) came in this step, not with logging, so services never take the user as a parameter. Only pino and the DB log lines are left for the logging step.
- Re-holding a seat you have already CONFIRMED returns `409 SEAT_TAKEN`; only your own unexpired HELD booking is returned with `200`.
- Cancelling a HELD booking past `expiresAt` marks it `EXPIRED` and returns `409 INVALID_STATE`.
- The seat map is served by `SeatMapController` in the bookings module (`GET /events/:eventId/seats`), as `ARCHITECTURE.md` already says.
- Services and repositories use plain domain types (`events.types.ts`, `bookings.types.ts`), because the dependency rules forbid services from importing Prisma types.
- The hold transaction is split: the repository does the atomic part (expire old rows, return the active booking or insert), the service decides what an existing booking means.
- AC1 is not ticked yet: its second half (same scenarios on Postgres) needs the database step.

## My feedback (verbatim)
(none yet)
