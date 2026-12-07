# Lab 5 performance report

Spec: [spec.md](spec.md). Raw output of every run: [runs/](runs/). Each number below can be repeated with the command in its section.

## 1. Setup

| | |
| --- | --- |
| Commit | `5154250fa877277da98c7eb20dc12ecaad3d08cf` (clean tree; `/version` of the measured app returns it) |
| Machine | 11th Gen Intel Core i5-11400H, 12 threads, 15 GB, Linux 7.0.0-44, Node v24.16.0 |
| Database | PostgreSQL 17.12 in Docker on the same machine, `pg_stat_statements` on |
| Load generator | k6 2.4.0 (`grafana/k6:2.4.0`, host network), on the same machine |
| Data | `npm run perf:seed`: 50 events, 50,000 seats, 205,000 bookings (5,000 `CONFIRMED`, 119,733 `EXPIRED`, 80,267 `CANCELLED`); bookings table with indexes 36 MB |
| App | `node dist/main.js`, one process, default settings (`LOG_LEVEL=info`, so every request is logged) |

The load generator, the app and PostgreSQL share 12 threads and the desktop was in use: absolute numbers belong to this machine. One app process, one warm-up run, then five measured runs of 30 s per scenario, and the bookings the load made are deleted between runs. The load average before each run was 1.6 to 4.5, which is the noise the min–max spreads below contain.

## 2. Calibration (rates of the baseline)

Arrival-rate ladder, one 15 s run after a warm-up per rate ([runs/calibration/](runs/calibration/)). p99 of all requests, ms:

| L1 req/s (arrival rate) | 50 | 100 | 150 | 200 | 300 | 400 |
| --- | --- | --- | --- | --- | --- | --- |
| p99 | 18 | 21 | 38 | 3,710 | 4,941 | 9,700 |
| dropped iterations | 0 | 0 | 0 | 196 | 1,603 | 3,472 |

| L2 iterations/s | 60 | 150 | 300 | 600 | | L3 iterations/s | 80 | 200 | 400 | 800 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| p99 | 7.5 | 3.8 | 4.4 | 12.4 | | p99 | 4.4 | 3.6 | 5.4 | 98 (78 dropped) |

L1 has a knee between 150 and 200 requests per second; L2 and L3 take several times more. Baseline rates: **L1 120, L2 500, L3 500** iterations per second, below the knee of each, so the percentiles describe a working system and not a queue.

## 3. Baseline load

`RATE_L1=120 RATE_L2=500 RATE_L3=500 LOAD_LABEL=baseline npm run load`. Milliseconds, median of 5 runs [min–max].

| Scenario | Request | p50 | p95 | p99 |
| --- | --- | --- | --- | --- |
| **L1** 125.0 req/s | all | 7.91 [7.85–7.95] | 16.52 [16.38–16.78] | 22.25 [21.72–22.79] |
| | seat map | 8.14 [8.13–8.21] | 17.37 [16.96–17.49] | 22.91 [21.80–22.98] |
| | hold | 2.98 [2.86–3.02] | 15.39 [15.05–15.68] | 23.32 [21.76–24.86] |
| | events | 0.80 [0.79–0.84] | 5.59 [5.34–7.52] | 10.40 [9.51–10.83] |
| | confirm | 1.22 [1.16–1.29] | 1.90 [1.79–6.62] | 6.79 [3.64–7.60] |
| | cancel | 1.23 [1.20–1.34] | 2.26 [1.99–6.74] | 6.39 [5.26–7.55] |
| **L2** 594.2 req/s | all | 1.69 [1.69–1.70] | 2.61 [2.59–2.66] | 6.86 [5.83–9.68] |
| | hold | 1.75 [1.75–1.76] | 2.68 [2.65–2.73] | 7.32 [5.96–10.35] |
| | cancel | 1.07 [1.06–1.10] | 1.62 [1.62–1.78] | 5.57 [4.62–7.63] |
| **L3** 989.0 req/s | all | 1.85 [1.84–1.88] | 3.69 [3.03–4.32] | 11.85 [7.62–15.75] |
| | hold | 2.10 [2.07–2.15] | 4.76 [3.72–6.03] | 17.29 [10.98–23.63] |
| | cancel | 1.06 [1.06–1.09] | 1.90 [1.62–2.29] | 6.98 [4.41–8.46] |

No failed requests and no dropped iterations in any measured run. L1 repeats tightly (p99 spread 1 ms); L2 and L3 p99 spread is wider (6 to 10 ms, 8 to 16 ms): at the tail a few milliseconds is noise on a shared machine, and the report does not read more than that from it.

The same `hold` request has p50 3.0 ms and p95 15.4 ms in L1 but p50 1.8 ms and p95 2.7 ms in L2, which does 4.7 times the request rate. The first reading of this was that L1 holds wait behind the seat-map CPU work. That was wrong; section 8 has the measured cause.

## 4. Baseline profile: CPU against waiting, memory

`PROFILE_LABEL=baseline npm run profile` (30 s per scenario after a 10 s warm-up; the V8 CPU profiler adds overhead, so latencies in this run are higher than in section 3 and are not the baseline).

| | L1 | L2 | L3 |
| --- | --- | --- | --- |
| App process CPU time / wall time | 23.1 s / 30.5 s (76% of one core) | 20.4 s / 30.5 s (67%) | 26.3 s / 30.5 s (86%) |
| Event loop idle (waiting) | 38% | 51% | 33% |
| PostgreSQL execution time / wall | 3.2 s (0.11 connection busy) | 0.9 s (0.03) | 2.1 s (0.07) |
| Peak RSS | 402 MB | 376 MB | 374 MB |

The app waits for the database a small part of the time: PostgreSQL executes statements for 0.03 to 0.11 connections on average, and the process is the busy one. The app is **CPU-bound on one thread**, which is why L1 has a knee at 160 requests per second.

**L1: where the CPU time goes** (share of busy time of the event loop; `.cpuprofile` self time):

| Share | Function |
| --- | --- |
| **53.3%** (10.0 s of 30.5 s) | `byLabel`, `dist/events/prisma-events.repository.js:14` = `src/events/prisma-events.repository.ts`, the `localeCompare(..., { numeric: true })` sort of the seats |
| 4.3% | garbage collector |
| 3.7% | `(program)` |
| 2.4% | `utf8Slice` (native) |
| 2.0% | `writev` (native) |

By area: `src/events` 53.8%, node internals 12.1%, `@prisma/client` 10.6%. `byLabel` ran 10.0 s for 2,486 seat maps (the number of `listSeats` calls): about **4.0 ms per seat map**, half of the 8.1 ms median.

L2 and L3 have no hot function: `@prisma/client` 37–38%, node internals 29–30%, `pg` 6–7%, `pino` 4–5%, each frame under 9% (`writev` 8.2–8.6%, the log lines). Those are the costs of the request path, spread out.

Top statements by total database time, L1: `SELECT ... FROM seats WHERE event_id` 1,773 ms (2,486 calls, 0.71 ms), `SELECT ... FROM bookings WHERE seat_id = ANY(...)` 1,332 ms (0.54 ms), the insert 41 ms. In L3 the row lock `SELECT ... FOR UPDATE` is 465 ms in total for 15,001 calls (0.031 ms): it waits, but little.

## 5. Database analysis

`EXPLAIN_LABEL=baseline npm run perf:explain` ([runs/baseline/explain.txt](runs/baseline/explain.txt)): `EXPLAIN (ANALYZE, BUFFERS)` of every query of F1–F5 on the seeded data, writes rolled back. Execution time, ms:

| Query | Plan | Rows | ms |
| --- | --- | --- | --- |
| `events.list` | seq scan + sort | 50 | 0.017 |
| `events.listSeats` | bitmap scan on `seats_event_id_label_key` | 1,000 | 0.427 |
| `bookings.findActiveBySeatIds` (1,000 ids) | bitmap scan on `bookings_active_seat_key` (partial index) | 91 | 0.457 |
| hold: lock seat, expire, active, insert | index scans, insert | 1 | 0.022 / 0.014 / 0.011 / 0.156 |
| confirm, cancel, expire | primary key | 1 | 0.058 / 0.045 / 0.032 |

Every query uses an index and runs in under half a millisecond on 205,000 bookings. The partial index serves the active-bookings read, so **no index is justified by these plans**. The database is not where the time goes.

## 6. Bottleneck (AC5)

**Result of the choice rule (worst p99, largest database-time share, CPU share):** the F1 seat map, `GET /events/:eventId/seats`, which `bookings` owns (`SeatMapController` → `BookingsService.seatMap`).

- **Load:** L1 has the worst p99 of the three scenarios (22.3 ms against 11.9 ms for L3 and 6.9 ms for L2), 70% of its requests are seat maps, and the app saturates at about 160 requests per second in L1 against about 1,300 in the L3 mix (calibration).
- **Profile:** `byLabel` is 53% of the busy time of L1, 4 ms of every seat map.
- **Database:** the two queries of the seat map are 3,105 of 3,200 ms of database time in L1.
- **Effect on the rest:** the other L1 requests wait behind that CPU work too (after the fix `events` p99 falls from 10.4 to 1.5 ms and `confirm` from 6.8 to 2.2 ms). The `hold` p95 of 15.4 ms does **not** come from it: it stays at 12.7 ms after the fix (section 8).

Which part of `bookings` this is, exactly:

| Part | Where | Finding |
| --- | --- | --- |
| Sort of 1,000 seats with `localeCompare` | `PrismaEventsRepository.listSeats`, called by `BookingsService.seatMap` through `EventsService` | **The hot spot**, 53% of CPU. It lives in the `events` repository, but only the bookings seat map calls it for a whole event. |
| `findActiveBySeatIds` with 1,000 ids in `ANY(...)` | `PrismaBookingsRepository` | 0.54 ms per call, 42% of database time; indexed, not slow |
| The atomic hold (row lock, expire, insert) | `PrismaBookingsRepository.hold` | **Not a throughput bottleneck** up to 990 req/s in L3: p99 17 ms, lock waits 0.03 ms per call. Its p95 tail in L1 is the commit flush of PostgreSQL, not this code (section 8) |

Open for the author (the spec makes the extraction wait for this): the data says the weak part of `bookings` is the seat-map read path, not the hold. The library of the next step takes the bookings rules with `hold` behind `BookingStore`, as agreed.

## 7. After the local fix (AC6)

**The fix** (`8a82fb7`; the sort now lives in `BookingService.seatMap` of `booking-core`, moved with the rules in `722fcab`): `byLabel` called `localeCompare(b, 'en', { numeric: true })` for every comparison, which builds a collator each time; one shared `Intl.Collator('en', { numeric: true })` gives the same order (the contract test `A9, A10, B1` and the 92 database tests pass). No index was added: section 5 shows none is justified, so there is no plan test either. Measured on `303f86e` (clean tree), same rates, same commands with `LOAD_LABEL=after-fix` and `PROFILE_LABEL=after-fix`. Milliseconds, median of 5 runs [min–max]:

| | Baseline | After the fix |
| --- | --- | --- |
| L1 all, p50 | 7.91 [7.85–7.95] | **3.83** [3.82–3.86] |
| L1 all, p95 | 16.52 [16.38–16.78] | **5.32** [4.99–5.55] |
| L1 all, p99 | 22.25 [21.72–22.79] | **12.51** [10.75–12.62] |
| L1 seat map, p50 / p95 / p99 | 8.14 / 17.37 / 22.91 | **4.03 / 5.45 / 8.54** |
| L1 hold, p50 / p95 / p99 | 2.98 / 15.39 / 23.32 | 2.65 / 12.65 / 13.56 |
| L1 events, p99 | 10.40 | 1.47 |
| L2 all, p99 | 6.86 [5.83–9.68] | 5.55 [4.91–12.98] |
| L3 all, p99 | 11.85 [7.62–15.75] | 13.84 [5.54–16.91] |

L1 improves well outside the spread of both runs: p50 halves, p95 falls to a third, p99 falls by 44%. L2 and L3 do not touch the seat map; their differences are inside the spread (L3 p99 13.8 against 11.9 is noise: its own runs span 5.5 to 16.9 ms).

| Profile (L1) | Baseline | After the fix |
| --- | --- | --- |
| App process CPU / wall | 23.1 s / 30.5 s (76% of a core) | 11.7 s / 30.5 s (38%) |
| Event loop idle | 38% | 76% |
| `byLabel` share of busy time | 53.3% | 4.5% |
| Peak RSS | 402 MB | 371 MB |

The seat map no longer has a hot function: the largest frames are the garbage collector (7.5%), `utf8Slice` (5.4%) and Fastify's serialization (4.6%). The app now has headroom in L1; the remaining cost per request is spread over Prisma, `pg` and Fastify like in L2 and L3. The database time of L1 is unchanged (2.9 s against 3.2 s): the same queries, 0.64 and 0.48 ms each.

**The guard.** `perf/k6/load.js` thresholds fail `npm run load` (exit 1) when the seat map goes over p95 10 ms or p99 15 ms (the limits sit between the fixed 5.5 / 8.7 and the old 17 / 22), when another request's p99 passes two to three times its worst measured value, when more than 1% of requests fail, or when more than 50 iterations are dropped. Checked both ways with `RATE_L1=120 LOAD_RUNS=1`: with the fix exit 0 (p99 8.8 ms); with the old `localeCompare` the run crossed a threshold and exited 1 (p99 60.6 ms; its warm-up dropped 123 iterations). The thresholds are local only: a shared CI runner is too noisy for a latency limit.

The `hold` row is the exception: p95 12.65 ms against 15.39, because the sort was not the cause of its tail. Section 8 finds the cause.

## 8. Why the L1 `hold` p95 stays at 12 ms

The `hold` request is 3.0 / 15.4 ms (p50 / p95) in L1 and 1.8 / 2.7 ms in L2, which does 4.7 times the request rate. Fixing the sort left it at 2.65 / 12.65, so the sort was not the cause (the first version of section 6 said it was; that was an inference, not a measurement). Everything below ran at L1 120 req/s on the seeded data; raw runs are in `runs/diag/`.

**Ruled out:**

| Suspect | Evidence |
| --- | --- |
| The seat map blocking the event loop | `d2-no-seat-map` (no seat map, same hold rate): hold p95 13.2 ms. `d3-holds-only`: 9.1 ms. Event-loop delay p99 under 2 ms in all three. |
| Slow SQL | `pg_stat_statements`: the four hold statements run 0.01–0.16 ms each; the `hold_seat` call 0.13 ms on average, 2.3 ms at most. |
| Pool or connection churn | 5 new database sessions in a 30 s run (`pg_stat_database.sessions`). |
| Raw disk speed | Paced `fdatasync` of 8 KB on the same disk: p99 under 1 ms, over 5 ms in 0.1–0.4% of calls. |
| Lock waits | Row-lock statement 0.03 ms per call in L3, which has far more contention. |

**What the data shows.** The latency is bimodal. In the app log of one run, 90% of the 3,154 `POST /bookings` took 1–3 ms and 8% took 10–18 ms, most of them 11–12 ms. The slow ones spend those 11 ms in the single database call, while PostgreSQL itself reports 0.13 ms on average for it, and they are as common for a refused hold (409, 9%) as for a created one (8%). A refused hold also takes the row lock, which by PostgreSQL's design assigns a transaction id and writes a WAL record (not measured here). So the time is outside statement execution, and the commit of a transaction that wrote is what remains.

**Experiment.** The same L1 run with `ALTER DATABASE ticket_booking_perf SET synchronous_commit = off`, interleaved with the default (3 runs of 30 s after a warm-up each; milliseconds, median [min–max]):

| Round | `synchronous_commit` | hold p50 | hold p95 | hold p99 |
| --- | --- | --- | --- | --- |
| 1 | on (default) | 2.64 | 11.97 [8.61–12.87] | 13.83 |
| 1 | off | 1.14 | **1.60** [1.57–2.04] | 2.70 |
| 2 | on (default) | 1.82 | 46.32 [11.57–55.51] | 81.36 |
| 2 | off | 1.26 | **2.10** [1.95–2.19] | 2.63 |

Round 2 with the default has a disturbed machine (the seat map p95 is 66 ms in that block, against 6–12 ms elsewhere), so its numbers are only a sign that the tail can be worse. The effect of the setting is not in doubt: the tail goes away every time the commit does not wait for the WAL flush. **Cause: the synchronous commit of a write on a lightly loaded PostgreSQL waits about 11 ms for 8% of the holds.** It is not a defect of the application code. Not established: why the same flush costs 0.3 ms in a bare `fdatasync` loop and 11 ms inside PostgreSQL (the WAL writer and the Docker volume are the candidates). Under load (L2, L3) commits share flushes and the tail is gone.

**What the code could do, and what was done.** Nothing is changed in the code for this tail.

- Tried and reverted (`7e9e97d`, reverted in the next commit): the six round trips of the hold became one call of a SQL function. At low load a round trip costs about 1 ms (a bare `pg` client: 1.4 ms per transaction back to back, 4.7–5.5 ms with 20–80 ms between them; the single call 0.8 and 1.9–2.2 ms), and in L1 the hold p50 went from 2.65 to 1.62 ms (`runs/diag/after-hold-fn`). The p95 stayed at 11.5 ms, as the experiment above predicts. It was reverted because it does not fix the tail, was made without the author's approval, and moves the row lock out of the Prisma adapter into the database, against AC8 (the lock, the transaction and the SQL stay in the adapter behind `BookingStore`).
- Rejected by the author: `synchronous_commit = off` for holds, which would take the p95 to about 2 ms at the price of durability.

The L1 hold p95 of about 12 ms therefore stays in the numbers. It is a property of this machine's commit flush on a lightly loaded PostgreSQL, not of the application code; the guard for `hold` is p99 under 60 ms.

## 9. After the extraction (AC11)

**What changed:** the booking rules are `BookingService` in `packages/booking-core`; the seat order (the shared collator) moved into its `seatMap`, so `PrismaEventsRepository.listSeats` returns the rows unsorted. Nothing else moved: the hold is still the Prisma transaction with the row lock. Measured on `722fcab` (clean tree), AC power, same data, same rates and commands as the baseline: `RATE_L1=120 RATE_L2=500 RATE_L3=500 LOAD_LABEL=after-extraction npm run load` and `PROFILE_LABEL=after-extraction npm run profile` (raw runs in [runs/after-extraction](runs/after-extraction)). Milliseconds, median of 5 runs:

| | Baseline | After the fix | After the extraction |
| --- | --- | --- | --- |
| L1 all, p50 / p95 / p99 | 7.91 / 16.52 / 22.25 | 3.83 / 5.32 / 12.51 | **3.89 / 5.51 / 12.76** |
| L1 seat map | 8.14 / 17.37 / 22.91 | 4.03 / 5.45 / 8.54 | 4.07 / 5.46 / 9.16 |
| L1 hold | 2.98 / 15.39 / 23.32 | 2.65 / 12.65 / 13.56 | 2.80 / 13.05 / 13.90 |
| L1 events | 0.80 / 5.59 / 10.40 | 0.70 / 1.02 / 1.47 | 0.74 / 1.07 / 1.77 |
| L2 all | 1.69 / 2.61 / 6.86 | 1.65 / 2.67 / 5.55 | 1.51 / 2.41 / 10.79 |
| L3 all | 1.85 / 3.69 / 11.85 | 1.78 / 3.94 / 13.84 | 1.71 / 3.59 / 12.32 |

| Profile | Baseline | After the extraction |
| --- | --- | --- |
| L1 process CPU / wall, event loop idle | 23.1 s / 30.5 s (76%), 38% | 11.2 s / 30.5 s (37%), 75% |
| L2 | 20.4 s (67%), 51% | 18.0 s (59%), 57% |
| L3 | 26.3 s (86%), 33% | 24.2 s (79%), 39% |
| Peak RSS, L1 / L2 / L3 | 402 / 376 / 374 MB | 375 / 370 / 374 MB |

**Reading.** The last row is within the spread of the "after the fix" row for L1 (p50 3.86–4.03 against 3.82–3.86 is a 0.1 ms step; p95 5.08–6.49 contains 5.32; p99 12.46–12.99 against 10.75–12.62 is 0.14 ms over its maximum) and equal or better for the p50 and p95 of L2 and L3. The L1 hold p95 stays at 13 ms: section 8, a property of the commit flush on this machine. The p99 of L2 is higher (10.79 [4.21–20.04] against 5.55 [4.91–12.98]) with overlapping ranges; the tail of these runs moves by that much between sessions (the baseline spread of the L2 p99 was 5.8–9.7, the L3 one 5.5–16.9), and the interleaved comparison below finds no difference between the code before and after the extraction.

**Same machine state, before against after.** The first attempts at this table ran on battery power after a restart (governor `powersave`, TLP active) and single runs froze for about 1.7 s, for the old and the new code alike. I stopped them and compared the code before the extraction (`bbbc7e4`, a separate worktree) with the code after it (`9aca4b3`, the extraction before the sort moved), interleaved, two rounds, 3 runs each, L1 at 120 and L2 at 500 requests per second, medians (p50 / p95 / p99, ms):

| Round | Code | L1 all | L1 hold p95 | L2 all |
| --- | --- | --- | --- | --- |
| 1 | before | 3.92 / 7.20 / 12.49 | 12.61 | 2.80 / 8.27 / 20.01 |
| 1 | after | 3.88 / 5.14 / 12.27 | 12.64 | 2.49 / 7.60 / 35.90 |
| 2 | before | 3.94 / 6.64 / 12.72 | 12.85 | 1.76 / 5.26 / 17.16 |
| 2 | after | 3.86 / 5.86 / 12.55 | 12.78 | 1.73 / 3.14 / 7.43 |

Before and after are the same inside each round, and both show the same freezes in single runs (a maximum p99 of 1.6 to 1.7 s). `summary.json` and `profile.json` now record the power source and the governor (`da5c03e`), so a run on battery is visible. The final run above is on AC; the governor is still `powersave`.

**The guard.** `npm run load` exited 1 on this run: in L2 run 1 the `cancel` p99 was 25.17 ms against the limit of 25 (the same run has an `all` p99 of 20 ms; runs 2 to 5 are 4 to 11 ms). The limit is not loosened to make it pass: it is the same tail noise as above, in one of five runs. Every run has 0 failed requests; No iteration was dropped except one in L3 run 5. Warm-ups are not measured and are not part of the exit code.

The numbers are one machine, one session: the claim of this section is that the extraction changed nothing measurable, not an absolute speed.


## Commands

```bash
npm run db:up && npm run perf:seed        # database and data
LOAD_LABEL=baseline RATE_L1=120 RATE_L2=500 RATE_L3=500 npm run load
PROFILE_LABEL=baseline RATE_L1=120 RATE_L2=500 RATE_L3=500 npm run profile
EXPLAIN_LABEL=baseline npm run perf:explain
```

Without `LOAD_LABEL` the output goes to `docs/lab-5/runs/local/`, which is not committed. `LOAD_RUNS`, `LOAD_WARMUPS`, `LOAD_DURATION` and `LOAD_SCENARIOS` shorten a run.

Diagnostics of section 8 (not part of the baseline): `LOAD_LABEL=diag/<name> LOAD_RUNS=3 LOAD_SCENARIOS=L1 RATE_L1=120 npm run load`, with `L1_MIX=0,15,10,5` (no seat map) or `0,0,10,5` (holds only) and `RATE_L1` lowered to keep 12 holds per second; the commit setting with `docker exec ticket-booking-service-postgres-1 psql -U postgres -c "ALTER DATABASE ticket_booking_perf SET synchronous_commit = off"` (and `RESET` after).
