# 12 — README and acceptance check

## Step goal
Update the README, verify AC11 for real, and tick the acceptance criteria that have evidence. Covers AC11, AC12 and the closing of the lab.

## My input (verbatim)
> Yes, continue

## AI questions and my answers (verbatim)
None.

## AI result
- `7f62236` `docs`: the README describes the running service: how to start it (`db:up`, `db:migrate`, `db:seed`, `start`), the environment variables, the endpoints and errors, `check` and `test:db`, and links to the Lab 2 docs. I ran every command in it on the development database: migrate (nothing pending), seed (2 events, 60 seats), and the real app with a hold, a second user refused (`409 SEAT_TAKEN`), confirm and cancel.
- `3f920f9` `docs`: AC1–AC6 and AC8–AC14 ticked in `spec.md`.

AC11, run for real: with this project's PostgreSQL container stopped (`docker compose stop`), `npm run check` exits 0 (108 tests, 0 dependency violations) and `npm run test:db` fails with "Cannot create a test database ... Start PostgreSQL with npm run db:up". After `npm run db:up`, `npm run test:db` exits 0: 12 suites, 82 tests.

Evidence per criterion (all in the repository):

| AC | Evidence |
| --- | --- |
| AC1 | `test/bookings.prototype.spec.ts` (no database, committed before the Prisma step) and `test/db/bookings-api.db.spec.ts`, the same scenarios |
| AC2 | `test/error-handling.spec.ts`, `test/events.spec.ts`, the shared scenarios |
| AC3 | `test/db/parallel-holds.db.spec.ts` (20 users, one seat; also with the index dropped) |
| AC4 | `test/db/active-seat-index.db.spec.ts`, `test/db/prisma-repositories.db.spec.ts` |
| AC5 | `test/helpers/bookings-api.scenarios.ts` (marked AC5), run in memory and on PostgreSQL |
| AC6 | `test/request-logging.spec.ts`, `test/error-handling.spec.ts`, `test/db/db-logging.db.spec.ts` (same `X-Request-Id` sent by many requests) |
| AC8 | `startup-failure`, `retry`, `db-errors`, `health.smoke`, `db/failures`, `db/timeouts` |
| AC9 | `test/db/seat-map-queries.db.spec.ts` |
| AC10 | `test/dependency-rules.spec.ts` |
| AC12 | ADRs 0003–0005, `ARCHITECTURE.md`, README, `docs/lab-2/audit.md` |
| AC13 | `test/db/seat-taken.db.spec.ts`, `test/seat-taken.spec.ts` |
| AC14 | `test/db/time-zone.db.spec.ts` |

**AC7 is not ticked.** The criterion says `grep` finds no `try`/`catch` in controllers or services. In the feature modules it finds none (`src/events`, `src/bookings`, `src/health`). But `src/infra/prisma/prisma.service.ts` has one, in the query extension that logs a query and maps an unavailable database to `DbUnavailableError`, and its file name ends in `.service.ts`. `PrismaService` is an infrastructure provider, not a domain service, and the repositories have a `catch` too (`insertHeld`, for the unique violation). I did not reword the criterion or move the code to dodge the grep. Decision for the author: (a) tick AC7 and say in the spec that it covers controllers and services of the feature modules, (b) move the extension to its own file (`query-extension.ts`) so that the grep finds nothing, or (c) leave AC7 open.

Left as it is: the three "Decision (author)" lines in the audit, and `DEFENSE.md`, which is yours. The development database now holds one `CANCELLED` booking from the manual run.

## My feedback (verbatim)
> You can tick ac7, just change the wording so infra and repositories can catch errors if they only log or translate them and throw them again.

| # | What was wrong (against which spec item) | Fix | Commit |
| - | ---------------------------------------- | --- | ------ |
| 1 | AC7 forbade `try`/`catch` in anything named `*.service.ts`, which caught `PrismaService` (infra) | Spec first: infra and repositories may catch an error to log, translate or retry it, and otherwise rethrow it; AC7 ticked | `5fcd146` |

Check of the new wording against every `try`/`catch` in `src/` (`grep -rnE "\\b(try|catch)\\b" src`):

| Place | What it does | Fits AC7 |
| --- | --- | --- |
| controllers, services, pipes, guards | no `try`/`catch` | yes |
| `prisma.service.ts` (query extension) | logs the failure, then throws `DbUnavailableError` or the same error | yes (log, translate) |
| `prisma-bookings.repository.ts` (`insertHeld`) | translates the unique violation to `SeatTakenError`, else rethrows | yes (translate) |
| `retry.ts` | catches a retryable error and runs the transaction again; any other error, and the last one, is rethrown | yes, but only because I added "retry" to your wording: with "log or translate" alone it would not fit, since it swallows the error while it retries |
| `main.ts` (`bootstrap().catch`) | logs `startup failed` and exits with 1 | entry point, not infra or a repository: it ends the process instead of rethrowing |
| `seed.ts` | `try`/`finally` only, no `catch` | yes |
| `all-exceptions.filter.ts` | the `catch(exception)` method of the one filter, not a `catch` block | yes |

Please confirm the word "retry" and the `main.ts` exception.

Later feedback on the same step:
> Add a link in readme to defense.md.

> Add a one-line db schema to the spec with the three tables, booking statuses, timestamptz, and the partial unique index. Also drop the environment line from design so the length stays the same, readme already covers it anyway.

| # | What was wrong (against which spec item) | Fix | Commit |
| - | ---------------------------------------- | --- | ------ |
| 2 | README did not link `docs/lab-2/DEFENSE.md` | Link added to the Docs list | `4e38810` |
| 3 | The spec had no statement of the data model | New Design bullet "Schema" (three tables, statuses, `timestamptz`, partial unique index); the "Environment" bullet removed; the "Safety net" and "Time" bullets shortened so as not to repeat it. The spec went from 863 to 868 words (`wc -w`), not exactly the same | `fd00f71` |

