# 08 — Failure handling and database logging

## Step goal
Fail fast at start-up, retry transactions, return 503 when the database is gone, and log every database query under the request's `processId`. Covers AC8 and the database half of AC6.

## My input (verbatim)
> Yes, continue

## AI questions and my answers (verbatim)
None.

## AI result
Commit `2bb46ee` `feat(infra)`:
- `PrismaService` no longer extends `PrismaClient`. It wraps one extended client and exposes `$queryRaw`, `$executeRaw` and `transaction()`, which is all the repositories use. The client extension logs each query (`db query`: operation, duration, outcome, row count or error code, never values) and turns "database unavailable" errors into `DbUnavailableError` (503). `transaction()` retries up to 3 times after the first attempt on `40001`, `40P01` and Prisma `P2034`, with a short backoff plus jitter, and logs each retry.
- `onModuleInit` runs `SELECT now()`. `main.ts` catches the failure, logs `startup failed` (level fatal) and exits with 1; `abortOnError: false` so Nest does not call `process.abort()`.
- `db-errors.ts` classifies errors (retryable, unavailable, unique violation, SQLSTATE); `retry.ts` is the retry loop; `createPgAdapter` now also sets `statement_timeout` (10 s) and `connectionTimeoutMillis` (5 s), because pg waits for ever by default.
- Tests: `test/db-errors.spec.ts`, `test/retry.spec.ts` (a fake throwing `40001` twice, then success; gives up after 3 retries; a non-retryable error is tried once), `test/startup-failure.spec.ts` (closed port: `app.init()` rejects; the real `main.ts`, built with `tsc`, exits with 1 and logs one `startup failed` line), `test/health.smoke.spec.ts` (stub `PrismaService`), and in `test:db`: `failures` (TCP proxy cuts the database while a hold waits: 503 with `processId` and the matching `db query` error line; a real deadlock between two transactions, retried once, both finish), `timeouts` (statement timeout and connection timeout are "unavailable"), `db-logging` (8 holds, 3 seat maps and 1 list in parallel: every line has one of the sent `processId`s and each request has its own `db query` lines).
- `ARCHITECTURE.md`, coding standards and checks updated.

Evidence: `npm run check` exits 0 (106 tests, no database); `npm run test:db` 78 passed. Mutations, each seen failing: `isUnavailable` always false (23 failed in `npm test`, 2 in `failures`), retry disabled (6 and 1), start-up check removed (2).

Findings:
- The first mid-request test returned 500, not 503. The pg driver throws a plain `Error: Connection terminated unexpectedly` when the socket dies under a query; it is not a Prisma error, so my first classifier missed it. The unit tests with Prisma-shaped fakes had passed; only the real socket cut showed it. `isUnavailable` now also recognizes these driver errors.
- With a killed backend between queries (idle pooled connection) the pool recovers by itself and the next query works, so no 503 is expected there.

Decisions I made that the spec does not state, to confirm at review:
- "Retry 3 times" is read as 3 retries after the first attempt (4 attempts in all).
- A query cancelled by the statement timeout (`57014`) and a pool connection timeout are "unavailable" (503) and are not retried.
- A wrong password (`28P01`) mid-request is not "unavailable": it stays 500 (a configuration error). At start-up any failure exits.
- DB lines are logged at `info`, every query, which is a lot of lines per request; the lab asks for every DB operation to be traceable.
- The start-up test builds the app into `node_modules/.cache/startup-failure-build` with `tsc`, so it runs inside `npm test`, before `npm run build`.

Not done yet: the N+1 check (AC9), ADRs, audit, README, ticking the ACs.

## My feedback (verbatim)
> All 4 choices are accepted. When db isn't accepting connections, requests should return 503 instead of 500, so add a test for that too.

| # | What was wrong (against which spec item) | Fix | Commit |
| - | ---------------------------------------- | --- | ------ |
| 1 | Design "Failures" and AC8: a database closed to connections (SQLSTATE `55000`, "not currently accepting connections") gave `500`, not `503 DB_UNAVAILABLE` | `isUnavailable` accepts `55000` with that message only (the code is generic); unit test of the classifier and an HTTP test in `test:db` on a database closed with `ALLOW_CONNECTIONS false` (503, error line with code `55000`, `200` after reopening). Seen failing without the fix: `500` | `f3f5eed` |

The four choices (3 retries after the first attempt, statement timeout gives 503 with no retry, a wrong password mid-request stays 500, DB lines at `info`) are accepted and need no change.
