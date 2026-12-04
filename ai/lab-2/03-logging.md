# 03 — Logging bound to the business-process id

## Step goal
Every log line written while a request is handled carries that request's `processId`. Covers AC6 for everything except the DB operation lines, which need the Prisma client extension and come with the database step.

## My input (verbatim)
> Continue with logging

## AI questions and my answers (verbatim)
None. The step follows the approved spec (Design: Context, Logging).

## AI result
- `de48b91` `feat(infra)`: pino logger with a mixin that reads `processId` and `userId` from the `AsyncLocalStorage` context; `AppLogger` (Nest `LoggerService` on pino) so Nest's own logs and `new Logger(...)` in our classes go through it; `onRequest` and `onSend` hooks write `request received` and `request completed`; the exception filter writes `request refused` (4xx) or `request failed` (5xx); `BookingsService` logs `seat held`, `booking confirmed`, `booking cancelled`, `hold expired`. Adds `pino` as a direct dependency.
- Docs: `docs/ARCHITECTURE.md` gets the `infra/logging` module.

Evidence: `npm run check` exits 0 on `de48b91` (58 tests, depcruise 0 violations). `test/request-logging.spec.ts` sends 10 concurrent requests with distinct `X-Request-Id` values (holds, reads, an unknown route, a request with no user) and asserts that every captured line has one of those ids, each request has exactly one `request received` and one `request completed`, and each `seat held` line has the id of the request that created that booking. A malformed JSON body is also logged under its request id. The test fails when the mixin is removed, when the logging hooks are registered before the context hook, and when the completion line is written late. A real run of `node dist/main.js` shows the same lines on stdout, with `processId` and `userId` on request lines and none on start-up lines.

Decisions I made that the spec does not state, to confirm at review:
- The log has `level` as pino's number, ISO `time`, no `pid` or `hostname`.
- The user id from `X-User-Id` is logged as `userId` on every request line. The URL is logged with its query string.
- Lines outside a request (start-up, shutdown) have no `processId`; AC6 is about request lines.
- Level comes from `LOG_LEVEL` (default `info`). Tests capture lines in memory instead of writing them.
- Not done yet, by design: the Prisma client extension that logs each DB operation (needs the database step), so the DB half of AC6 is still open and AC6 is not ticked.

## My feedback (verbatim)
(none yet)
