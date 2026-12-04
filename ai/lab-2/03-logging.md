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
Given after the database step, before the audit (the audit part of the same message is in `11-audit.md`):
> Also, fix this before the audit. The app accepts any valid X-Request-Id that was sent by the client, which means the client chooses the request id. Two concurrent requests which send the same id end up having the exact same processId in the logs, which goes against ac6. Always generate our own processId and log the client X-Request-Id separately.

| # | What was wrong (against which spec item) | Fix | Commit |
| - | ---------------------------------------- | --- | ------ |
| 1 | AC6 "concurrent requests never share one" broke when two requests sent the same valid `X-Request-Id`: the hook used it as the `processId` (Design, Context) | Spec first: `processId` is always generated, the client value is only logged as `clientRequestId`; AC6 names the same-id case | `628392c` |
| 2 | Same finding, code | The hook always uses `randomUUID()`; the `request received` line carries `clientRequestId` (cut to 128 characters). The earlier tests, which sent their own ids and expected them back, now read the id from the response header. New: requests with one shared `X-Request-Id` get distinct ids (unit, HTTP logging and PostgreSQL tests). Seen failing when the hook trusts the header again | `9195ce9` |

My own earlier test used the client id as the process id in every request, which hid the problem. ADR 0003 is updated.
