# 07 — Prisma repositories

## Step goal
Replace the in-memory repositories with Prisma ones and prove the double-booking rules on PostgreSQL. Covers AC1 (DB half), AC3, AC4 (second half), AC13.

## My input (verbatim)
> Yes, continue

## AI questions and my answers (verbatim)
None.

## AI result
Commit `da32ef7` `feat(bookings)`:
- `src/bookings/prisma-bookings.repository.ts`: the hold is one transaction (lock the seat row `FOR UPDATE`, set the seat's old `HELD` rows to `EXPIRED`, return the active booking or insert). Confirm, cancel and expire are one conditional `UPDATE ... RETURNING` each. A unique violation on the partial index becomes `SeatTakenError`.
- `src/events/prisma-events.repository.ts`; both module files bind the Prisma classes.
- The in-memory repositories moved to `test/fakes/`; shared contract suites (`test/helpers/*-repository.contract.ts`) run against the fakes and the Prisma repositories.
- `test/db/`: `parallel-holds` (20 users, one seat: one `201`, 19 `409`, one row; also with the index dropped, so the lock works alone), `seat-taken` (AC13), `prisma-repositories`, `bookings-api` (the F1–F5 scenarios of the prototype test, now on PostgreSQL). `test/seat-taken.spec.ts`: fake repository throwing `SeatTaken` gives `409`.
- `ARCHITECTURE.md` and the coding standards updated.

Evidence: `npm run check` exits 0 (67 tests, no DB); `npm run test:db` 70 passed. Mutation: removing `FOR UPDATE` fails the parallel test that has the index dropped (with the index kept, the safety net still gives one winner, as designed).

Finding: Prisma's pg adapter reports the unique violation as `P2010` with the database code in `meta.driverAdapterError.cause.originalCode`, not `meta.code` as I first assumed; the AC13 tests failed until `isUniqueViolation` read the real shape.

Not done yet: fail-fast bootstrap, retries on `40001`/`40P01`, `503`, DB operation logging (AC6, AC8), N+1 check (AC9), ADRs, audit, README.

## My feedback (verbatim)
(none yet)
