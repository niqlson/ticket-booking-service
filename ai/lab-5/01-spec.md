# 01 — Spec

## Step goal
Turn my intent and answers into `docs/lab-5/spec.md` (Goal, Scenarios, Design, AC1–AC13, Non-goals) before any code. Covers the input for all Lab 5 ACs.

## My input (verbatim)

Prompt 1:
> Lab 5, branch feat/lab5. Course files: ../materials/definition-of-done/dod-with-ai.pdf, ../labs/lab-5/task.md

Prompt 2 (intent paragraph, hand-written, and answers to the questions below):
> Try finding real bottlenecks locally, don't go to app deployment. After that, it would be wise to create a library from weakest module with DI and a typed contract. You should measure again after that. It can be considered done only after both npm run load and npm run profile create numbers and both CI and staging /version stay green.
>
> 9. The part of bookings that is bottleneck must be shown in the baseline.
> 11. It would be great if atomic hold stayed behind BookingStore
> Default for the others.

## AI questions and my answers (verbatim)

### Questions (asked after prompt 1; answered by prompt 2)

> I've read the Lab 5 task, the DoD, the standards, ARCHITECTURE.md, the Lab 4 spec and log, and the bookings and events code. Before I write `docs/lab-5/spec.md`, CLAUDE.md and the DoD need two things from you: **your own intent paragraph** (a few sentences on what this lab should achieve) and answers to the questions below. Every question has a default, so "default" is a valid answer.
>
> Some facts from the code that shape the questions:
> - The service is an API with no frontend, so Lighthouse, PageSpeed and web-vitals have nothing to measure.
> - It's already strict TypeScript, so "JS → TS" becomes "a typed public contract for the library".
> - The seed data is tiny (2 events × 30 seats, no bookings). EXPLAIN ANALYZE on that won't say anything useful.
> - `docs/standards/checks.md` says "no Makefile, npm scripts are the entry points", and the DoD agrees ("для Node.js достатньо npm run …").
>
> **Measurement**
> 1. **Load tool?** Default: k6, run from the `grafana/k6` Docker image so nothing gets installed on the host. Scenarios are JS files in `perf/`, and `summaryTrendStats` gives p50/p95/p99 directly. Alternative: autocannon (npm). It doesn't report p95, only p97.5.
> 2. **Load scenarios ("typical work")?** Default, three scenarios:
>    - **L1 browse-heavy mix** at a constant arrival rate: 70% seat map, 15% `GET /events`, 10% hold, 5% confirm or cancel.
>    - **L2 sale:** many users hold random seats in one large event.
>    - **L3 hot seats:** 50 users fight over 10 seats, which stresses the row lock.
>
>    Rates and durations get fixed after a calibration run and written into the spec.
> 3. **Where to measure?** Default: locally. The built app (`node dist/main.js`) runs on the host and Postgres 17 runs from docker-compose; the machine spec goes into the report. I wouldn't use staging: Render free has a fraction of a CPU and a cold start, and Neon free throttles.
> 4. **Data volume?** Default: `npm run perf:seed` with configurable sizes, into a separate `ticket_booking_perf` database: 50 events × 1,000 seats, plus about 200k past bookings (mostly EXPIRED or CANCELLED), so the query plans are realistic.
> 5. **Repeats and spread?** Default: one warm-up run, then 5 measured runs per scenario. The report gives the median of p50/p95/p99 and the min–max spread. Small raw k6 summary JSONs get committed under `docs/lab-5/runs/`.
> 6. **Profiling: CPU vs waiting, and RAM?** Default, nothing added to `src/`:
>    - `node --cpu-prof` for hot functions (the top frames go into the report; the `.cpuprofile` is not committed).
>    - The node process's CPU% and RSS, sampled with `ps` every second during a run.
>    - `pg_stat_statements` (enabled in docker-compose) for time spent in the database.
>    - CPU vs waiting = process CPU time compared with wall time and DB time.
> 7. **`make load` / `make profile`?** Default: `npm run load` and `npm run profile`, with no Makefile. The spec records why (checks.md and the DoD). Each run sets `GIT_SHA=$(git rev-parse HEAD)` and records `GET /version`, so every result is tied to a commit.
> 8. **DB analysis?** Default: `EXPLAIN (ANALYZE, BUFFERS)` of every F1–F5 query on the perf data, with row counts, in `docs/lab-5/perf-report.md`. An index gets added only if a plan justifies it, and it goes through `prisma/indexes/`, which would be the first real use of the Lab 4 mechanism.
>
> **Bottleneck and library**
> 9. **How is the "most vulnerable module" chosen?** Default: by a rule written in the spec. The module behind the worst p99 or the largest DB-time share under L1–L3 wins. You confirm the choice after the baseline report, before any extraction. My guess is `bookings` (hold transaction + row lock), but the data decides.
> 10. **"Bottleneck protected": what counts?** Default: fix it if the fix is local (an index, a query), then show a before/after table. Two guards stay behind:
>     - k6 `thresholds` (p95/p99 limits) that make `npm run load` exit 1 when exceeded. Local only, too noisy for CI.
>     - If an index is added, a `test:db` test asserting the plan uses it. That one runs in CI.
> 11. **Library location and shape?** Default: an npm workspace in this repo, `packages/booking-core`. It's pure TypeScript with no NestJS and no Prisma, and exports:
>     - the domain rules (hold, confirm, cancel, seat map, expiry)
>     - types and errors
>     - port interfaces: `BookingStore`, `SeatCatalog`, `Clock`, `UserContext`
>
>     The app keeps the Prisma adapters and wires the library. Alternatives: a plain `src/libs/` folder (weaker boundary), or a separate repo published to a registry (more setup than this lab needs).
> 12. **DI design?** Default: plain constructor injection of the ports, with no container inside the library. Nest wires it in the app with a `useFactory` provider. Alternative: the library ships a Nest dynamic module (`forRoot({ store })`), which is less wiring but ties the library to Nest.
> 13. **Typed contract and "the base module knows nothing about implementations": how is it enforced?** Default:
>     - The library builds `.d.ts` files, and its `package.json` `exports` exposes only `index`.
>     - New dependency-cruiser rules: the library imports nothing from `src/`, `@nestjs/*` or `@prisma/*`, and `src/` imports the library only by package name, never by a deep path.
>     - Each new rule gets a firing case in `test/dependency-rules.spec.ts`.
>     - The `BookingsService` unit tests move with the code and keep 100% coverage. Stryker paths get updated.
>
> **Docs**
> 14. **ADRs?** Default:
>     - **0012:** the module boundary (what's in the library, what stays in the app).
>     - **0013:** the DI design.
>     - **0014:** k6 and the measurement method.
> 15. **Audit?** Default: `docs/lab-5/audit.md`, with three parts:
>     - each bottleneck claim checked against the measured numbers
>     - proof that the library is independent (depcruise output plus a deliberately broken import)
>     - the top-3 table
> 16. **Non-goals (default):** Lighthouse, PageSpeed and web-vitals (no frontend), load tests in CI, load against staging, horizontal scaling and caching layers, publishing the library to a registry.
>
> Please send your intent paragraph plus answers (e.g. "1–8 default, 11: …").

## AI result

- `docs/lab-5/spec.md`: commit `57a4aa0` (`docs: add lab 5 spec`), 976 words by `wc -w` (Lab 4's spec is 1024).
- How my answers were read:
  - "Try finding real bottlenecks locally, don't go to app deployment": all measurement is local; staging is not measured (Non-goals).
  - Answer 9: AC5 requires the baseline to name the bottleneck inside `bookings` (method and query), with numbers from load, profile and EXPLAIN.
  - Answer 11: AC8 and the Library bullet: the atomic hold is one `BookingStore.hold` call; no SQL, transaction or lock in the library.
  - "Measure again after that": AC11, a baseline / after-fix / after-extraction table.
  - "Done only after both `npm run load` and `npm run profile` create numbers and both CI and staging `/version` stay green": AC12. The merge to `main` is yours, so the staging half can only be ticked after you merge the PR.
  - Everything else: the defaults of questions 1–8, 10, 12–16.
- Assumptions not stated by me, to confirm at review:
  - The fix for a local bottleneck (AC6) is made before the extraction, so the table has three rows (baseline, after fix, after extraction). If you want the extraction measured without a fix in front of it, say so.
  - AC10 includes running `npm run mutation` once on the moved code (about 8 minutes).
  - The task's "JS → TS" is read as a typed public contract for the library, since the project is already strict TypeScript (AC7).
  - k6 runs from the `grafana/k6` Docker image, so `npm run load` needs Docker.

## My feedback (verbatim)
> Approve spec

No changes to the spec.
