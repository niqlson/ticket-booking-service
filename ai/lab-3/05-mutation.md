# 05 — Mutation testing with Stryker

## Step goal
Run StrykerJS on the five files in the spec, classify every survivor, strengthen the weak tests and fix the break threshold at the score reached (AC8, AC9, AC10).

## My input (verbatim)
> First of all, change the spec wording so it matches the merged coverage run. Also, it would be great to add a test for invalid HOLD_TTL_SECONDS check. You can go with Stryker after.

(The first two requests are logged with their fixes in `04-test-all.md`.) During the first full run:

> Too much ram used by Stryker, try setting concurrency to 1 and maxTestRunnerReuse to about 50.

## AI questions and my answers (verbatim)
None in this step.

## AI result
- `stryker.config.json`, `npm run mutation`, `.stryker-tmp/` ignored. Final settings: Jest runner on `jest.config.js` (the no-database tests), `perTest` coverage analysis, `enableFindRelatedTests: false`, `concurrency: 1`, `maxTestRunnerReuse: 50`, `thresholds.break: 99.35`.
- The three Stryker commits, in order: `8c7a2a0` (setup, report-only first run), `78f8dae` (run all tests per mutant), `ec13615` (set the threshold).
- Strengthening commits: `e345a64` pipe, `0d73a68` retry backoff, `42f3b36` db-errors, `4494c48` filter, `eaff93e` service, `75e055e` retry jitter, `9fef81c` db-errors message.
- `docs/lab-3/mutation-report.md`, commits `bf9d465` and `d573a08` (a miscount fixed): the scores, the 69 baseline survivors grouped and classified, the 2 final survivors (both equivalent), the 12 timeouts.
- Scores: first run 69.03% (wrong, see below) → baseline 77.74% (227 killed, 14 timeouts, 59 survived, 10 uncovered) → final **99.35%** (296 killed, 12 timeouts, 2 survived).
- Verification, real output:
  - Final full run: `npm run mutation` → exit 0, 24 min 4 s, `Final mutation score` 99.35.
  - Threshold both ways: `hold-booking.pipe.ts` alone → 100.00, "greater than or equal to break threshold 99.35", exit 0; with `test/unit/hold-booking.pipe.spec.ts` moved away → 86.36, "under breaking threshold", exit 1; the file was moved back.
  - `npm run check` → exit 0 (15 suites, 218 tests, then the 80-test unit run).
- Problems on the way, and what I found:
  - Memory: with 2 workers each Jest ESM test runner process reached about 4 GB, the machine had about 1 GB free, and you stopped my run. Setting 1 worker and a runner restart every 50 mutants made memory cycle between about 0.5 and 4 GB. The cost: a full run went from 3.5 min (2 workers, and wrong, see next) to about 22–24 min. Separately, the earlier `test:coverage` run was killed (exit 137), see `04-test-all.md`.
  - The first score was wrong: hold-booking.pipe.ts showed 22 survivors out of 22. `testsCompleted` was 0 for every one, so no test ran against them. I first suspected the `-t` name filter, then found Stryker's default `--findRelatedTests` selects no test for a file that is reached only through the Nest controllers. My first attempt to turn it off did not apply (the `sed` did not match the reformatted JSON), so the second run gave the identical 69.03%; the debug log showed the option missing from the config and I set it properly. Corrected baseline: 77.74%.
  - A `pkill -f stryker` I used to stop a run also matched my own shell command and ended the call; I stopped the processes by PID afterwards.
  - `--mutate` given twice keeps only the last file, so a "retry and db-errors" check only ran `db-errors.ts`; the final full run is the evidence for both.
  - Static mutants (module-level sets and regexes) take most of the time: Stryker warned that 23 static mutants take 87% of the run. I did not turn `ignoreStatic` on, because it would hide the survivors in `db-errors.ts` constants.
- Assumptions, to confirm at review:
  - `break` is 99.35, the exact final score rounded down to two decimals. A single mutant flipping between "timeout" and "killed" cannot lower it (both count as detected); one flipping to "survived" would fail the run, which is the intent.
  - I classified the 12 timeouts as detected without investigating why eight of them time out (said so in the report).
  - I killed the typeof-guard mutants on non-string SQLSTATE and message with small tests instead of calling them acceptable; only the two `Set.has` guards stayed as equivalent.
  - AC8, AC9 and AC10 stay unticked in the spec until the whole lab is verified.

## My feedback (verbatim)
> Too much ram used by Stryker, try setting concurrency to 1 and maxTestRunnerReuse to about 50.

| # | What was wrong (against which spec item) | Fix | Commit |
| - | ---------------------------------------- | --- | ------ |
| 1 | AC8 asks `npm run mutation` to run on the files in Design, but with two workers the Jest runner used so much memory that the machine ran out of RAM during the run | `concurrency: 1` and `maxTestRunnerReuse: 50` in `stryker.config.json` | `ec13615` |
