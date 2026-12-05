# 09 — N+1 check on the seat map

## Step goal
Show that the seat map runs the same number of queries for 10 and for 200 seats. Covers AC9.

## My input (verbatim)
> Yes, continue

## AI questions and my answers (verbatim)
None.

## AI result
Commit `f94dec1` `test(bookings)`: `test/db/seat-map-queries.db.spec.ts` creates an event with 10 seats and one with 200 (every third seat held, every fifth confirmed), calls `GET /events/:id/seats` with a known `X-Request-Id` and counts the `db query` log lines that carry that `processId`. `ARCHITECTURE.md` (F1 row) says three queries.

No production code changed: the seat map was written batched from the start. `EventsService.listSeats` checks the event (1 query) and reads its seats (1); `BookingsService.seatMap` reads the active bookings of all seats with one `seat_id = ANY(...)` (1).

Evidence: 3 queries for 10 seats and 3 for 200; the available flags are right (the number of unavailable seats equals the number of active bookings). Mutation: a per-seat booking lookup in `findActiveBySeatIds` (the N+1) gives **12 queries for 10 seats** (so 202 for 200) and fails the test (`Expected: 3, Received: 12`). `npm run check` exits 0; `npm run test:db` 81 passed.

For the audit (not written yet): the N+1 never existed in a committed version, so the audit must say it was avoided by design and prove it with the mutant counts above; it should not claim a bug that was fixed.

## My feedback (verbatim)
(none yet)
