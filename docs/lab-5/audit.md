# Lab 5 audit

Three checks: each bottleneck claim against the measured numbers, the independence of `booking-core` (with a deliberately broken import), and the top-3 mistakes of the AI work. Numbers are from [perf-report.md](perf-report.md).

## 1. Claims against the numbers

| Claim | Where | Check | Result |
| --- | --- | --- | --- |
| The app is CPU-bound on one thread; the database waits are small | report section 4 | Baseline: 76% of one core in L1, PostgreSQL busy 0.11 connections. After the fix and the extraction: 37–38% in L1, 0.09 connections | Holds |
| 53% of the L1 busy time is the seat sort (`byLabel`, `localeCompare` building a collator per call), about 4 ms per seat map | section 4 | One shared `Intl.Collator`: `byLabel` is 4.5% of the busy time after the fix and 4.5% after the extraction; seat map p50 8.14 to 4.03 / 4.07 ms | Holds |
| The fix halves p50 and cuts p95 to a third in L1 | section 7 | 7.91 / 16.52 ms to 3.83 / 5.32 ms; after the extraction 3.89 / 5.51 ms | Holds |
| Every F1–F5 query uses an index, under half a millisecond; no index is justified | section 5 | `EXPLAIN (ANALYZE, BUFFERS)` on 205,000 bookings; database time in L1 is 2.9 s of 30.5 s | Holds |
| The atomic hold is not a throughput bottleneck | section 6 | L3 (50 users, 10 seats) at 990 req/s: hold p99 15.2 ms median, 0 failed; the row lock costs 0.03 ms per call | Holds. One L3 run reached a hold p99 of 38 ms: tail noise of this machine |
| **L1 holds are slow because they wait behind the seat-map CPU work** | first version of sections 3 and 6 | After the sort fix the hold p95 stays at 12.65 ms; runs without the seat map keep 13 ms; `synchronous_commit = off` takes it to 1.6–2.1 ms | **Wrong.** The cause is the commit flush of PostgreSQL (section 8 of the report). Corrected in `49f8af4` |
| One call for the hold makes it faster | `7e9e97d` | p50 2.65 to 1.62 ms, p95 unchanged | Reverted (`eaa5d73`): it does not fix the tail, was not approved, and moved the lock out of the Prisma adapter |
| The extraction changes nothing measurable | section 9 | Interleaved before / after on the same machine state: L1 p50 3.92 / 3.94 against 3.88 / 3.86 ms, hold p95 12.6–12.9 both; the final table is within the spread of the "after the fix" row for L1 | Holds. The L2 p99 has a wider tail than before (10.8 against 5.6 ms, overlapping ranges) |

`npm run load` exits 1 on the final run: the L2 `cancel` p99 reached 25.17 ms in one of five runs (limit 25). The limit was not loosened; the cause is tail noise (report section 9).

## 2. The library is independent

- `packages/booking-core/package.json`: no `dependencies`, `exports` only `"."` (types `dist/index.d.ts`); `npm run build` emits the `.d.ts` files.
- Its unit tests run `BookingService` on fakes (`packages/booking-core/test/`), with no Nest container and no database; 100% coverage and a mutation score of 100.
- `npm run depcruise` (over `src` and `packages/booking-core/src`) enforces two rules, each with a firing case in `test/dependency-rules.spec.ts`: `library-imports-nothing-outside` and `library-only-by-package-name`.
- The atomic hold is one `BookingStore.hold` call. The library has no SQL, transaction or lock; the row lock stays in `PrismaBookingsRepository`.

A deliberately broken import: `booking-service.ts` was given an import of `@nestjs/common` and of `src/infra/prisma/prisma.service.ts`, and `seat-map.controller.ts` an import of the library by its file path. `npm run depcruise` exited 5:

```text
  error prisma-only-in-repositories: packages/booking-core/src/booking-service.ts → src/infra/prisma/prisma.service.ts
  error no-circular: packages/booking-core/src/booking-service.ts →
      src/infra/prisma/prisma.service.ts →
      src/common/errors/domain.errors.ts →
      packages/booking-core/src/index.ts →
      packages/booking-core/src/booking-service.ts
  error library-only-by-package-name: src/bookings/seat-map.controller.ts → packages/booking-core/src/booking-service.ts
  error library-imports-nothing-outside: packages/booking-core/src/booking-service.ts → src/infra/prisma/prisma.service.ts
  error library-imports-nothing-outside: packages/booking-core/src/booking-service.ts → node_modules/@nestjs/common/index.js

x 5 dependency violations (5 errors, 0 warnings). 73 modules, 170 dependencies cruised.
```

Both files were restored (`git checkout`) and `npm run depcruise` is clean again (73 modules, 167 dependencies).

One test was edited by the move, and it is named here instead of hidden: the events repository contract test `lists the seats of an event in row and number order` no longer asserts an order, because the order is now the seat map's rule in the library (the author asked for the sort to live in `BookingService.seatMap`). The assertion moved to the library's unit test and to a seat-map scenario that runs on the in-memory fakes and on PostgreSQL. No other test was edited.

## 3. Top-3

| What was wrong | Against which spec item | Fix |
| --- | --- | --- |
| The L1 `hold` tail was explained as waiting behind the seat-map CPU, and the sort fix was presented as the cause. It was an inference, not a measurement; the p95 stayed at 12.7 ms | AC5 and AC6: the bottleneck claim must come with numbers that show it | The author's review ("Sort wasn't the real cause..."). Section 8 isolates it (runs without the seat map, `pg_stat_statements`, `synchronous_commit` A/B): the commit flush. Report corrected in `49f8af4` |
| A SQL function `hold_seat` replaced the hold transaction: unapproved, no effect on the tail, and the lock moved out of the Prisma adapter | AC8: the Prisma adapter keeps the row lock | Reverted with `git revert` (`eaa5d73`) on the author's instruction; `synchronous_commit` not used |
| The seat order lived in `PrismaEventsRepository`, outside the library, so the rule that was the measured bottleneck was not in `booking-core` | AC7 and the choice of the weakest module | Moved into `BookingService.seatMap` (`722fcab`); mutation score still 100 |

Also found while measuring: the first final runs were taken on battery power and froze for about 1.7 s in single runs, for the old and the new code alike. They were stopped, the extraction was compared with the old code in an interleaved run, and the power source and the governor are now recorded in every `summary.json` and `profile.json` (`da5c03e`).

## 4. Done gate (AC12)

| Check | State |
| --- | --- |
| `npm run load` and `npm run profile` on the final commit produce numbers | Done on `722fcab`: [runs/after-extraction](runs/after-extraction) (load exit 1 on a tail threshold, see section 1; profile exit 0) |
| `npm run check` exits 0 | Done; run again on the last commit |
| The four CI jobs are green on the PR | Open: the PR is not opened yet |
| After the author merges: staging `/version` returns the merge SHA, green `deploy` run linked in a PR comment | Open: after the merge |
