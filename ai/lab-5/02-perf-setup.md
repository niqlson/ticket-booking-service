# 02 — Perf database, seed, load runner and profile runner

## Step goal
Build the measurement tooling for Lab 5. Covers AC1 (`npm run perf:seed`), AC2 (`npm run load`) and AC3 (`npm run profile`). The baseline numbers themselves (AC2–AC5) are the next step.

## My input (verbatim)
No new prompt: the work follows `docs/lab-5/spec.md` (approved in step 01).

## AI questions and my answers (verbatim)
None in this step.

## AI result

Commits:
- `63aac03` `feat(infra): add the perf database and npm run perf:seed`: `docker-compose.yml` loads `pg_stat_statements`; `perf/seed.ts` (SQL only, `generate_series`) creates `ticket_booking_perf` with 50 events, 50,000 seats and 205,000 bookings (5,000 `CONFIRMED`, 119,733 `EXPIRED`, 80,267 `CANCELLED`); a second run changes nothing.
- `fc0054d` `feat(infra): add npm run load with k6 scenarios L1-L3`: `perf/k6/load.js`, `perf/load.ts` and helpers; one app process per scenario, a warm-up run, then measured runs; median and min-max in `summary.json`; exits 1 when a k6 threshold is crossed.
- `d5efb57` `feat(infra): add npm run profile`: V8 CPU profile, `/proc` CPU and RSS sampling every second, `pg_stat_statements`.
- Calibration ladder (15 s runs after a warm-up, raw output in `docs/lab-5/runs/calibration/`): L1 holds p99 18 / 21 / 38 ms at 50 / 100 / 150 req/s and falls over at 200 (p99 3.7 s, 196 dropped iterations). L2 and L3 stay flat far beyond: L2 p99 12 ms at 600 iterations/s; L3 p99 5 ms at 400/s and 98 ms with drops at 800/s. Rates for the baseline: L1 120, L2 500, L3 500.
- Two defects found while testing the tooling, fixed before the first commit that contained them: the k6 script sent a JSON content-type with an empty body on confirm and cancel (the app answered 400), and Nest's `enableShutdownHooks()` owns `SIGUSR2`, so the profiler trigger became an IPC message.

Design choices made without a question (to confirm at review):
- `perf/*.ts` runs with Node's own type stripping (`node perf/seed.ts`), no build step; `tsconfig.json` gets `rewriteRelativeImportExtensions` and `perf` in `include`, so `typecheck` and ESLint cover it.
- k6 is pinned to `grafana/k6:2.4.0` (`K6_IMAGE` overrides it) and runs with `--network=host`.
- The app runs with its real default `LOG_LEVEL=info` (it logs every request), with output to a file, so the numbers include what production does.
- Between runs the runner deletes the bookings of users named `load-*` and runs `VACUUM (ANALYZE) bookings`, so each run starts from the seeded data.
- The profiler is V8's CPU profiler started and stopped by an IPC message from a preload (`perf/lib/profiler-preload.ts`), not `node --cpu-prof` on the whole process: this keeps the warm-up run out of the profile. It is the same profiler; the spec's wording says `--cpu-prof`.

## My feedback (verbatim)
_Pending._
