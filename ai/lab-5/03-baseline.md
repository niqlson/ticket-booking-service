# 03 — Baseline: load, profile, database analysis

## Step goal
Measure the service as it is and name the bottleneck. Covers AC1–AC5 (AC5 waits for the author's confirmation).

## My input (verbatim)
No new prompt: the work follows `docs/lab-5/spec.md`. The intent paragraph (step 01) asked to "try finding real bottlenecks locally" and, for answer 9, that "the part of bookings that is bottleneck must be shown in the baseline".

## AI questions and my answers (verbatim)
None in this step. The question for the author is at the end of the result.

## AI result

Commits:
- `4ce347f` `feat(infra): add npm run perf:explain`: `EXPLAIN (ANALYZE, BUFFERS)` of every F1–F5 query, writes rolled back.
- `6724bfc` `docs(lab-5): add the baseline report and raw runs`: `docs/lab-5/perf-report.md` and `docs/lab-5/runs/baseline/` (k6 exports, `summary.json`, `profile.json`, `explain.txt`).

Baseline taken on the clean commit `5154250`, with `RATE_L1=120 RATE_L2=500 RATE_L3=500` (chosen from the calibration ladder).

What the numbers say:
- L1 p50/p95/p99 is 7.9 / 16.5 / 22.3 ms; L2 1.7 / 2.6 / 6.9 ms; L3 1.9 / 3.7 / 11.9 ms. No errors, no dropped iterations.
- The app is CPU-bound on one thread: PostgreSQL is busy for 0.03 to 0.11 connections on average, and L1 saturates at about 160 requests per second.
- 53% of the busy time of L1 is `byLabel`, the `localeCompare` sort of the 1,000 seats of an event, about 4 ms of every seat map.
- Every query of F1–F5 uses an index and runs in under half a millisecond on 205,000 bookings: no index is justified.
- The atomic hold is not a bottleneck: up to 990 requests per second in L3 its p99 is 17 ms and the row lock costs 0.03 ms per call.

Things to confirm at review:
- The hot spot is in `PrismaEventsRepository.listSeats` (the `events` module), reached only from `BookingsService.seatMap`. The part of `bookings` that is the bottleneck is therefore the seat-map read path (F1), not `hold`. `perf-report.md` section 6 says this in a table.
- The profile run perturbs latency (V8 profiler): its percentiles are not the baseline.
- `docs/lab-5/runs/` and `perf/out/` are in `.prettierignore`: raw tool output is committed as it came out.

## My feedback (verbatim)
> Yes, confirmed

AC5 confirmed: the seat-map read path (the `byLabel` sort plus `findActiveBySeatIds`).
