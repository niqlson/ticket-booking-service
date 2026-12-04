# 01 — Spec

## Step goal
Turn my intent and answers into `docs/lab-2/spec.md` (Goal, Scenarios, Design, AC1–AC12, Non-goals) before any code. Covers the input for all Lab 2 ACs.

## My input (verbatim)

Prompt 1:
> Lab 2, branch feat/lab2. Course files: ../materials/definition-of-done/dod-with-ai.pdf, ../labs/lab-2/task.md

Prompt 2 (intent paragraph, hand-written, answer 0 below):
> All scenarios should work first on static data, then on real postgresql. The double-booking problem shouldn't happen. Every log line should be traced back to one request. To understand it's done, run npm run check, and the database tests should show that 20 parallel holds on one seat give exactly one success.

## AI questions and my answers (verbatim)

### Questions (asked after prompt 1; answered by prompt 2)

> Three things in the task clash with Lab 1 decisions. Questions 8, 11 and 17 cover them: idempotency against the three-table rule, failing fast at startup against `/health` running without a database, and DB tests against `check` needing no database.
>
> **A. Your input (no default, this has to come from you)**
>
> 0. **Intent paragraph.** 2–3 sentences in your own words: what Lab 2 delivers and when it counts as done.
> 1. **ADR 0003, how dependencies and context are passed.** Which options did you actually consider, and why did you pick one? The ones I see:
>    - (a) your own `AsyncLocalStorage` store, set by a Fastify `onRequest` hook. About 30 lines and no new dependency.
>    - (b) `nestjs-cls`, which wraps AsyncLocalStorage as a Nest module. One new dependency.
>    - (c) Nest request-scoped providers. The scope spreads to every class that injects them, so they're all re-created per request.
>    - (d) an explicit context argument.
>
>    *Suggested: (a)*, with resources like `PrismaService` staying in Nest DI.
> 2. **ADR on the DB/ORM.** The task asks for one. ADR 0002 already covers Prisma, but nothing records why PostgreSQL. *Suggested:* leave 0002 as it is and add an ADR for PostgreSQL only if you give me reasons. Also add ADR 0004 for how double booking is prevented (Q9).
>
> **B. API and scenarios**
>
> 3. **Endpoints.** All of them need `X-User-Id`.
>    - `GET /events`: list events.
>    - `GET /events/:eventId/seats`: the seat map, `{ id, label, available }` per seat (F1).
>    - `POST /bookings {seatId}`: returns `201` with a `HELD` booking (F2).
>    - `POST /bookings/:id/confirm` (F3) and `POST /bookings/:id/cancel` (F4).
>    - `GET /bookings/:id`: one of your own bookings.
>
>    Events and seats can't be created through the API. They come from a fixture file, used by the static prototype and later by the DB seed. *Suggested: this set.*
> 4. **Identity errors.** A missing or blank `X-User-Id` returns `401 USER_REQUIRED`. Someone else's booking returns `403 NOT_OWNER` (the alternative is `404`, so it doesn't reveal that the booking exists). *Suggested: 401 and 403.*
> 5. **Hold duration.** `HOLD_TTL_SECONDS` env var. *Suggested: 300.*
> 6. **Expiry (F5).** The seat is free as soon as `expiresAt` passes, because availability is computed on read. The row's status is set to `EXPIRED` the next time that booking is touched. Confirming an expired hold returns `409 HOLD_EXPIRED`. *Suggested:* no background sweeper (a non-goal).
> 7. **Errors.** One global exception filter. Services throw typed domain errors, and the filter maps them to HTTP. The body is `{ "error": { "code", "message" }, "processId" }`. Codes: `400`, `401`, `403`, `404`, `409` (`SEAT_TAKEN`, `INVALID_STATE`, `HOLD_EXPIRED`), `503 DB_UNAVAILABLE`, `500`. *Suggested: this.*
> 8. **Idempotency.** *Suggested:* idempotent by design, with no new table or column:
>    - Holding a seat you already hold returns your existing hold with `200`.
>    - Confirming your own `CONFIRMED` booking returns `200` with the same body.
>    - Cancelling your own `CANCELLED` booking returns `200` with the same body.
>
>    The alternative is an `Idempotency-Key` header. It needs a column or a 4th table, and Lab 1 fixed the model at exactly three.
>
> **C. Database**
>
> 9. **Preventing double booking.** The hold runs as one transaction in the repository. It locks the seat row (`SELECT … FOR UPDATE` through tagged-template `$queryRaw`), checks that no booking is active, and inserts. Confirm and cancel are each one conditional `UPDATE`. The alternatives were SERIALIZABLE with retries, or a partial unique index (preview feature, and it covers only `CONFIRMED`). *Suggested: the row lock.*
> 10. **Failures and retries.** Retry the transaction up to 3 times with a short backoff on `40001` (serialization failure) and `40P01` (deadlock). If the DB is unreachable or times out, return `503` with no retry. *Suggested: this.*
> 11. **Fail fast at startup.** `PrismaService` connects and runs `SELECT now()` on bootstrap, and the process exits if that fails. This replaces Lab 1's "does not connect at startup". `/health` still never queries the DB, and the smoke test swaps in a stub `PrismaService`. *Suggested: yes.*
> 12. **Local environment.**
>     - `docker-compose.yml` with Postgres 17 on host port `55432` (not 5432–5434).
>     - Prisma migrations, with the first migration committed.
>     - `prisma db seed` loads the same fixture the prototype uses.
>     - Tests create a throwaway database per run and drop it afterwards.
>
>     *Suggested: this.*
> 13. **Validation.** Nest's built-in pipes (`ParseUUIDPipe`) plus small hand checks for the body and header, with no new dependency. The alternative is class-validator + class-transformer, or zod. *Suggested: built-in.*
>
> **D. Context and logging**
>
> 14. **Business-process ID.** One per request. It's taken from an incoming `X-Request-Id` header if that's a valid UUID, otherwise generated. It's sent back in the `X-Request-Id` response header and in error bodies. The context holds `processId` and `userId`. *Suggested: this.*
> 15. **Logger.** pino, writing JSON lines. It's already installed through Fastify, but would become a direct dependency. A mixin adds `processId` and `userId` from the context to every line, and Nest's own logs go through it too. DB operations are logged through a Prisma client extension: model, operation, duration and outcome (row count or error code), without row data. *Suggested: pino.* The alternative is subclassing Nest's `ConsoleLogger`.
>
> **E. Prototype, tests, checks**
>
> 16. **Prototype first.**
>     - Step 1: in-memory repositories over the static fixture, behind the same interfaces, with every endpoint working.
>     - Step 2: Prisma repositories replace them, and the in-memory ones are deleted.
>
>     The git history shows both steps. *Suggested: this.*
> 17. **Checks.** `npm run check` still needs no database: service unit tests run against in-memory fakes in `test/`, plus the smoke test. A new `npm run test:db` runs the end-to-end and concurrency tests against the Postgres from docker-compose. *Suggested: this.* The alternative is to make `check` require a database.
> 18. **Key tests.**
>     - 20 parallel holds on one seat give exactly one `201`; the rest get `409`.
>     - Every log line written during a request, DB lines included, carries that request's `processId`.
>
>     *Suggested: both.*
> 19. **The deferred Lab 1 item.** A test runs dependency-cruiser on fixture files that deliberately break the rules: controller → repository, Prisma in a service, a cross-module repository import. It checks that each rule fires. *Suggested: include it.*
>
> **F. Docs**
>
> 20. **Audit and docs.** `docs/lab-2/audit.md` covers three things:
>     - the top-3 shortcuts or edge cases;
>     - N+1 queries: where they appeared and how they were fixed, with query counts taken from the DB logs;
>     - what happens on failures: DB down at startup, DB lost mid-request, lock contention.
>
>     ARCHITECTURE and README get updated too. `DEFENSE.md` stays yours. Non-goals for later labs: auth, a background expiry sweeper, CI, pagination, an admin API for events. *Suggested: this.*

### My answers
> 0. All scenarios should work first on static data, then on real postgresql. The double-booking problem shouldn't happen. Every log line should be traced back to one request. To understand it's done, run npm run check, and the database tests should show that 20 parallel holds on one seat give exactly one success.
>
> 1. a, because the task describes it and no new dependency.
>
> 2. Postgresql is the best choice here, because it provides the strongest data integrity guarantees: transactions, row locks, and partial unique indexes. Double-booking is a major problem, so it's best to be extra certain about completely removing the possibility of it. Also, my expertise with postgres is far greater than with other options. Nevertheless, I also considered sqlite (single writer, no row locks), mysql (no partial unique indexes), and mongodb (not relational).
>
> 3, 4, 5, 6, 7, 8: default.
>
> 9. Both: the row lock, plus a partial unique index on HELD and CONFIRMED as a safety net. Expired holds are set to EXPIRED in the same transaction before the insert.
>
> 10, 11, 12, 13, 14, 15, 16, 17, 18: default.
>
> 19. Default, plus: module-boundary must cover every module folder, not a hard-coded list.
>
> 20. Default.
>
> Extra: no mock payment, confirm means paid.

## AI result
- `docs/lab-2/spec.md` — commit `35a18e3` (`docs: add lab 2 spec`).
- Assumptions not stated by me, to confirm at review:
  - The partial unique index is declared in `schema.prisma` with the `partialIndexes` preview feature (ADR 0002), not as hand-written SQL in a migration.
  - ADR numbers continue from 0003; the spec names the three topics (PostgreSQL, context passing, double-booking prevention) but not the numbers.
  - AC numbering restarts at AC1 for this lab, as in Lab 1.
  - Confirming an expired hold returns `409 HOLD_EXPIRED` and the row ends `EXPIRED`.
  - Cancelling an `EXPIRED` booking, or confirming a `CANCELLED` one, returns `409 INVALID_STATE`.
  - Holding a seat that does not exist returns `404`.
- Size: `spec.md` is about 880 words, a little over Lab 1's 790, so it may need trimming to stay on one page.

## My feedback (verbatim)
> There is currently a conflict with ac5, so specify 20 different X-User-Id users (Ac3).
> /health returning 200 without a db should only be for the smoke test, where PrismaService is a stub.
> Partial unique index violation should be mapped to 409 SEAT_TAKEN, not 500, also don't forget to test it.
> 1 - light trim.
> 2, 3, 4 - fine.

(Points 1–4 refer to the review items listed under "AI result": spec length, partial index declaration, expired and cancelled bookings, trailer.)

| # | What was wrong (against which spec item) | Fix | Commit |
| - | ---------------------------------------- | --- | ------ |
| 1 | AC3 let the 20 parallel holds come from one user, which AC5 turns into idempotent `200`s instead of `409`s | AC3 now requires 20 different `X-User-Id` values | `31d769c` |
| 2 | AC8 and Design implied `/health` works without a DB in general, but the real app exits at startup without one (Design, Failures) | `/health` without a DB only in the smoke test with a stub `PrismaService` | `9f061cf` |
| 3 | No criterion for a unique violation on the partial index: it would surface as `500` | Design maps `23505` to `409 SEAT_TAKEN`, not retried; new AC13 with a `test:db` test and a unit test | `e86fa58` |
| 4 | Spec over one page | Light wording trim (983 → 962 words) | `185315b` |

### Round 2 (after the AI's summary of the first round of fixes)
> First AC13, would be great if you don't put a test-only bypass of the lock into production code. What you can do is test the repository insert against an active booking seat, then the real unique violation comes back as a 409 code. You can keep the unit test with the fake repository too.
>
> The spec is too big. Try cutting it to 800.

| # | What was wrong (against which spec item) | Fix | Commit |
| - | ---------------------------------------- | --- | ------ |
| 5 | AC13 forced the violation "by inserting past the lock", which needs a test-only lock bypass in production code | AC13 now calls the repository insert directly on a seat with an active booking, so the real `23505` comes back as `SeatTaken` → `409`; the fake-repository unit test stays; the spec forbids a test-only bypass in production code | `90dfd5c` |
| 6 | Spec over one page (962 words) | Cut to 795 words (`wc -w`) by removing repeated text between Design and the ACs and shortening wording. Dropped sentences: the seat-map query count in Design (AC9 covers it) and the "(own booking)" note on `GET /bookings/:id` | `46c83f5` |
