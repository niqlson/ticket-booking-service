# 05 — The booking-core library and the measurement after it

## Step goal
Extract the booking rules into `packages/booking-core` with ports and constructor injection (AC7, AC8, AC10), add the dependency rules (AC9), measure again (AC11), write the ADRs and the audit (AC13). The done gate (AC12) is open until CI and staging.

## My input (verbatim)
> Proceed with extraction after.

(the end of my feedback in step 04.)

## AI questions and my answers (verbatim)
None about the design. One question was about the machine, not the design: the AI reported that the laptop was on battery (governor `powersave`, TLP active) and that single runs froze for about 1.7 s, and asked me to plug in the charger and close the heavy applications. I answered with the first sentence of my first feedback message below ("I plugged it in.").

## AI result

Commits:
- `7f3e52a` `refactor(bookings): extract the booking rules into the booking-core library`: `BookingService` in a workspace package with no dependency, ports `BookingStore`, `SeatCatalog`, `Clock`, `UserContext`, `BookingLogger`, wired in one `useFactory`; the unit tests moved; build, Jest, Stryker, Dockerfile and the start-up test know the package. The atomic hold is one `BookingStore.hold` call; the row lock stays in `PrismaBookingsRepository`.
- `b9fe807` `feat(infra): add dependency rules for the booking-core library`: `library-imports-nothing-outside`, `library-only-by-package-name`, with firing cases.
- `9aca4b3` `docs(adr): add ADRs 0012-0014`.
- `da5c03e` `feat(infra): record the power source and CPU governor of a perf run`.
- `dfe274f` `docs(lab-5): document the library, its rules and the perf commands`.
- `722fcab` `refactor(bookings): sort the seats in the library's seatMap`: the seat order moved from `PrismaEventsRepository` into `BookingService.seatMap`, as asked. The events repository contract test no longer asserts an order (the one test edited by the move; named in `audit.md`), and the order is asserted in the library's unit test and in a seat-map scenario on the fakes and on PostgreSQL.
- The commit with the report section 9, `audit.md`, this log, the spec ticks and `runs/after-extraction`.

Checks on `722fcab`: `npm run check`, `test:db` (93), `test:e2e` (10), `test:coverage` (325), `npm run mutation` score 100. `npm run load` and `npm run profile` ran on AC power on the clean tree: the numbers are in report section 9; `npm run load` exited 1 because one L2 run had a `cancel` p99 of 25.17 ms against the limit of 25 (not loosened).

To confirm at review:
- The first final runs (on battery) were stopped; the extraction was compared with the old code in an interleaved run instead (report section 9), and the power source is now recorded.
- AC10 says "no test edited to fit"; the one contract test edit is the sort moving, as you asked.
- The revert commit `eaa5d73` has no `Co-Authored-By` trailer; history is not rewritten.
- AC12 stays open: CI on the PR and staging `/version` after your merge. At your request its wording changed: the green `deploy` run is linked in a PR comment, not in `audit.md`; you push and open the PR yourself.

## My feedback (verbatim)
> I plugged it in. Please make sure seat sort would go into library's seatMap, rerun after.

Against AC7 and the choice of the weakest module: the seat sort, the measured hot spot, lived in `PrismaEventsRepository`, outside the library. Fix: moved into `BookingService.seatMap`, and the final `npm run load` and `npm run profile` were rerun, `722fcab` (the report section 9 and the audit, `2f68d2d`).

> start again

The first rerun was stopped and started again from scratch (nothing was written to the repository by the aborted one).

> Change ac12, deploy run should instead be linked in a pr comment. I will push and open pr myself.

Fix: AC12 and the done-gate row of `audit.md` now say the green `deploy` run is linked in a PR comment, `f1028ae`.
