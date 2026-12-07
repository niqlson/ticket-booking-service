# DEFENSE — Lab 5: Performance and booking-core library

**AI use:** this lab was done with AI assistant (AI variant of Definition of Done). Trail: [`ai/lab-5/`](../../ai/lab-5/).

**1. What I asked AI for.** I asked AI to try finding real bottlenecks locally. After that, create library from weakest module with DI and typed contract, and measure again after that. It can be considered done only after both npm run load and npm run profile create numbers and both CI and staging /version stay green. Spec: [`spec.md`](spec.md).

**2. Top-3 discrepancies I found and fixed** (AI output ↔ spec):

| # | What was wrong (against which spec item) | My trail | Fix (commit) |
|---|---|---|---|
| 1 | AC5 — At first, AI thought reason why holds in L1 were slow was because of seat sort. He was wrong, because after sort fix hold p95 was still 12.7 ms, that's why I told him to find real cause after. It was database disk flush on commit, and report was corrected. | [`ai/lab-5/04-hold-tail.md`](../../ai/lab-5/04-hold-tail.md) · feedback | `49f8af4` |
| 2 | AC8 — AI rewrote hold without my permission. Moreover, it didn't even fix slow holds, and AC8 says row lock stays in Prisma adapter, so revert commit was done. | [`ai/lab-5/04-hold-tail.md`](../../ai/lab-5/04-hold-tail.md) · feedback | `eaa5d73` |
| 3 | AC5 — Seat sort was seat map bottleneck, yet even after library was separated, sort stayed in events code, so library didn't have bottleneck. As result, sort moved into library's seat map, with test. | [`ai/lab-5/05-extraction.md`](../../ai/lab-5/05-extraction.md) · feedback | `722fcab` |

**3. Key decision:** I chose to measure on my local machine instead of deployed version. If I did otherwise, numbers would be too random, because Render's free tier sleeps on fraction of CPU and Neon's free tier throttles. It is much easier to get consistent results locally. See [ADR 0014](../adr/0014-k6-and-the-measurement-method.md). Regarding DI I chose framework-free approach. Instead of using Nest dynamic module, which ties library to Nest, I chose to give dependencies via constructor with no Nest inside, so library has zero dependencies and tests run on simple fakes. See [ADR 0013](../adr/0013-booking-core-constructor-injection.md).

**4. Verification:** npm run load and npm run profile on commit 722fcab: L1 p50/p95/p99 went from 7.91/16.52/22.25 ms (baseline) to 3.89/5.51/12.76 ms after fix and extraction, and app's CPU in L1 went from 76% to 37% of core. npm run check, test:db (93 tests), test:e2e (10 tests) and mutation (100%) pass, and CI is green on PR [#7](https://github.com/niqlson/ticket-booking-service/pull/7). After merge, GET https://ticket-booking-service-42by.onrender.com/version returns merge commit (deploy run linked in comment on PR). Details: [`perf-report.md`](perf-report.md), [`audit.md`](audit.md).
