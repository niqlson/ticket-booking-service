# 04 — The L1 hold tail

## Step goal
After the local fix (AC6) the L1 `hold` p95 was still 12.7 ms. Find the real cause with measurements (AC5, AC6) and correct `docs/lab-5/perf-report.md` where it explained the tail wrongly.

## My input (verbatim)
> Sort wasn't the real cause because L1 hold p95 remains 12.7 ms after fix. Try finding real one.

## AI questions and my answers (verbatim)
None in this step.

## AI result

My feedback was right: the first version of `perf-report.md` said the L1 holds "wait behind the seat-map CPU work" and the sort fix was presented as the explanation. That was an inference from a comparison with L2, not a measurement. The sort fix is real (`byLabel` 53% of the CPU, seat map p95 17 to 5.5 ms) but it did not touch the hold tail.

What was ruled out, with the evidence in `docs/lab-5/perf-report.md` section 8 and `docs/lab-5/runs/diag/`:
- the seat map blocking the event loop (runs without the seat map or with holds only keep p95 9–13 ms; loop delay p99 under 2 ms);
- slow SQL (`pg_stat_statements`: 0.01–0.16 ms per hold statement);
- connection churn (5 sessions in a 30 s run);
- raw disk speed (paced `fdatasync` p99 under 1 ms).

What was found: the latency is bimodal (90% of holds 1–3 ms, 8% at 11–12 ms, spent in the one database call while PostgreSQL reports 0.13 ms for it). With `synchronous_commit = off` the hold p95 falls from 12 ms to 1.6–2.1 ms in two interleaved A/B rounds, so the tail is the synchronous commit of a write on a lightly loaded PostgreSQL. Not established: why the same flush costs 0.3 ms in a bare `fdatasync` loop.

Commits:
- `7e9e97d` `perf(bookings): make the atomic hold one database call`: the six round trips of the hold (BEGIN, four statements, COMMIT) became the SQL function `hold_seat` (migration `20261207120000_hold_seat_function`). L1 hold p50 2.65 to 1.62 ms; the p95 stays, as the experiment predicts. `PrismaService.retrying` was added so the call keeps the retry on 40001 and 40P01; the logging test now expects 2 queries instead of 5 (the same operation and row-count assertions).

Left open for the author (not applied, a durability decision): `SET LOCAL synchronous_commit = off` in `hold_seat` would take the p95 to about 2 ms; a crash could lose the holds acknowledged in the last 600 ms. `confirm` would stay synchronous.

## My feedback (verbatim)
_Pending._
