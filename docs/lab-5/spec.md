# Lab 5 spec: performance and an extracted library

## Goal
Find the real bottleneck of the running service with local measurements (load test, profiler, database analysis), show which part of `bookings` it is, then move the weakest module into its own library with dependency injection and a typed contract. Measure again afterwards. Everything runs locally; staging is not measured.

## Scenarios
F1–F5 from [Lab 1](../lab-1/spec.md), API from [Lab 2](../lab-2/spec.md), unchanged.
- **L1 browse-heavy mix** at a constant arrival rate: 70% seat map, 15% `GET /events`, 10% hold, 5% confirm or cancel.
- **L2 sale:** many users hold random seats of one large event.
- **L3 hot seats:** 50 users compete for 10 seats (stresses the row lock).
- **R1** A developer re-runs the load and the profile with one command each and gets numbers of the same shape, tied to a commit.

## Design
- **Where:** the built app (`node dist/main.js`) on the host, PostgreSQL 17 from `docker-compose.yml`, separate database `ticket_booking_perf`. The machine (CPU, RAM, OS, Node) is recorded in the report.
- **Data:** `npm run perf:seed` (sizes configurable, idempotent): 50 events × 1,000 seats and about 200k past bookings, mostly `EXPIRED`/`CANCELLED`.
- **Load:** k6 from the `grafana/k6` Docker image, scripts in `perf/`. `npm run load` runs L1–L3 and prints p50/p95/p99, request rate and error rate; k6 `thresholds` make it exit 1 when exceeded (local only, not in CI). Rates and durations are fixed after a calibration run and written into `perf-report.md`. One warm-up run, then 5 measured runs per scenario: the report gives the median and the min–max spread of each percentile.
- **Profile:** `npm run profile` starts the app with `node --cpu-prof`, runs the load, and reports the top frames, process CPU time against wall time against database time (`pg_stat_statements`, enabled in `docker-compose.yml`), and RSS sampled every second. No Makefile: `checks.md` and the DoD both use npm scripts. Each run records `GET /version`.
- **Database:** `EXPLAIN (ANALYZE, BUFFERS)` of every F1–F5 query on the perf data, with row counts. An index is added only if a plan justifies it, as a file in `prisma/indexes/`.
- **Choice rule:** the module with the worst p99 or the largest database-time share in L1–L3 is the one extracted; the baseline must name the part of `bookings` (method and query) that causes it. The author confirms the choice before any extraction. Expected: `bookings`.
- **Library:** npm workspace `packages/booking-core`, pure TypeScript, no NestJS, no Prisma. It exports the booking rules (seat map, hold, confirm, cancel, expiry), types, errors and ports `BookingStore`, `SeatCatalog`, `Clock`, `UserContext`. The atomic hold is one `BookingStore.hold` call: the library holds no SQL, transaction or lock; the row lock stays in the Prisma adapter in the app.
- **DI:** constructor injection of the ports, no container in the library. The app binds the library with a `useFactory` provider. Dependency-cruiser rules: the library imports nothing from `src/`, `@nestjs/*` or `@prisma/*`; `src/` reaches it only by package name, never a deep path.

## Acceptance criteria
- [x] **AC1** `npm run perf:seed` fills `ticket_booking_perf` with the sizes above; a second run adds nothing; row counts are in `perf-report.md`.
- [x] **AC2** `npm run load` runs L1–L3 and prints p50/p95/p99, rate and errors per scenario; `perf-report.md` has the baseline (warm-up + 5 runs: median and min–max), the machine, and the SHA from `/version`. Raw k6 summaries are in `docs/lab-5/runs/`.
- [x] **AC3** `npm run profile` prints top CPU frames, CPU vs wall vs database time and peak RSS; the baseline numbers are in `perf-report.md`.
- [x] **AC4** `perf-report.md` has the `EXPLAIN (ANALYZE, BUFFERS)` of every F1–F5 query and the table row counts.
- [x] **AC5** The baseline names the bottleneck inside `bookings` (method and query) and the choice rule's result, with numbers from load, profile and EXPLAIN. The author confirms it before extraction.
- [x] **AC6** If the fix is local (index or query), `perf-report.md` has a before/after table; an index goes through `prisma/indexes/`, and a `test:db` test asserts its plan. `npm run load` thresholds guard the result.
- [x] **AC7** `packages/booking-core` builds `.d.ts` files, its `package.json` `exports` expose only the index, it imports no NestJS, Prisma or `src/`, and the booking rules run in a test on fakes with no Nest container.
- [x] **AC8** The atomic hold is one `BookingStore.hold` call; the library has no SQL, transaction or lock; the Prisma adapter keeps the row lock, and the contract suite and the `parallel-holds` and `seat-taken` DB tests pass unchanged.
- [x] **AC9** The new dependency-cruiser rules pass in `npm run check`, each has a firing case in `test/dependency-rules.spec.ts`, and `audit.md` shows a deliberately broken import failing.
- [x] **AC10** The unit tests move with the rules and keep 100% coverage of them; the HTTP behavior is unchanged (`npm test` and `npm run test:all` pass with no test edited to fit); `npm run mutation` passes its threshold on the moved code.
- [x] **AC11** After the extraction `npm run load` and `npm run profile` run again; `perf-report.md` has a baseline / after-fix / after-extraction table, and the last row is within the baseline's spread or the difference is explained.
- [ ] **AC12** Done gate: on the final commit both `npm run load` and `npm run profile` produce numbers; `npm run check` exits 0; the four CI jobs are green on the PR; after the author merges it, staging `/version` returns the merge SHA (green `deploy` run linked in a PR comment).
- [ ] **AC13** ADRs: 0012 the library boundary, 0013 the DI design, 0014 k6 and the measurement method. `audit.md` checks each bottleneck claim against the measured numbers, shows the library's independence, and lists the top-3. README, `checks.md` and `ARCHITECTURE.md` are updated.

## Non-goals
Lighthouse, PageSpeed and web-vitals (no frontend); load tests in CI; measuring staging; caching layers and scaling; publishing the library to a registry; a Makefile.
