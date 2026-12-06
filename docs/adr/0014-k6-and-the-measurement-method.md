# ADR 0014: k6 in Docker, local runs, and how the numbers are taken

- Status: Accepted
- Date: 2026-12-07

## Context and problem statement

Lab 5 needs load numbers, a profile and a database analysis that point at a real bottleneck, taken locally and not on a deployment (the author's decision). Which tool generates the load, and what is the method that makes the numbers comparable between the baseline, the local fix and the extraction?

## Decision drivers

- The tail latencies p95 and p99 must come out of the tool.
- Nothing is installed on the host beyond what the project already needs.
- The same commands must be repeatable by the author and checked at the end of the lab (`npm run load`, `npm run profile`).
- The author accepted the defaults of the questions on tool, scenarios, repeats and data.

## Considered options

1. k6, from the `grafana/k6` Docker image, scenarios in `perf/k6/load.js`.
2. autocannon (an npm package).
3. k6 installed as a binary on the host.

## Decision outcome

Chosen option: **1**, because k6 reports any percentile (`summaryTrendStats`), has a constant arrival rate executor (the rate stays the same when the server is slow, so a slow server shows up as latency and dropped iterations instead of fewer requests), has thresholds that make a run exit 1, and needs no host install. autocannon reports p97.5 and not p95, and has no arrival-rate model. Installing k6 on the host (3) gives the same tool with a manual install step.

The method:

- **Where:** the built app (`node dist/main.js`, default `LOG_LEVEL=info`) on the host, PostgreSQL 17 from docker-compose, database `ticket_booking_perf` with 50 events, 50,000 seats and 205,000 bookings from `npm run perf:seed` (SQL `generate_series`, repeatable).
- **Scenarios:** L1 browse-heavy mix (70% seat map, 15% events, 10% hold, 5% hold then confirm or cancel), L2 sale, L3 hot seats. Rates come from a calibration ladder, below the knee of each scenario.
- **Repeats:** one warm-up run, then five of 30 s per scenario, in one app process per scenario; the report gives the median of each percentile and the min-max. The runner deletes the `load-*` bookings and runs `VACUUM (ANALYZE)` between runs.
- **Profile:** the V8 CPU profiler started and stopped by an IPC message (so the warm-up is outside it), `/proc` CPU and RSS every second, event-loop delay, and `pg_stat_statements`. The profile run perturbs latency, so its percentiles are not the baseline.
- **Database:** `EXPLAIN (ANALYZE, BUFFERS)` of every query of F1 to F5, on the same data.
- **Guards:** k6 thresholds sized from the measured numbers. They fail `npm run load` locally; they are not in CI, because a shared runner is too noisy for a latency limit.
- **Entry points:** `npm run perf:seed`, `npm run load`, `npm run profile`, `npm run perf:explain`; no Makefile ([checks.md](../standards/checks.md)). Every run records the commit SHA, the machine and whether the tree was clean.

### Consequences

Good:

- Numbers come with their spread, the commit and the machine, and the same command repeats them.
- A threshold turns a regression of the fixed bottleneck into a failing command.

Bad:

- Needs Docker for k6, and the numbers belong to one machine (a laptop with other programs running): a difference of a few milliseconds at the tail is noise, and some blocks are disturbed (perf-report.md, section 8).
- Running the load generator and the app on one host means they compete for cores.
- Numbers explain nothing alone. The first reading of the L1 `hold` tail (that it waited behind the seat-map CPU work) was an inference and was wrong; only isolating runs found the real cause (the commit flush of PostgreSQL). A claim in the report needs an experiment, not a comparison.
- A local run says little about Render and Neon, which have other CPUs and storage.

Revisit if: the project gets a production host, when a load test against a staging copy and a latency limit in CI become worth it.

## Pros and cons of the options

### 1. k6 in Docker (chosen)

- Good: percentiles, arrival-rate executor, thresholds, pinned image, no host install.
- Bad: needs Docker and a JavaScript scenario file that is not TypeScript.

### 2. autocannon

- Good: an npm package, no Docker, runs from TypeScript.
- Bad: no p95 (it reports p97.5), no constant arrival rate, no thresholds.

### 3. k6 on the host

- Good: no container start.
- Bad: a manual install the author would have to repeat, and a version that is not pinned in the repository.
