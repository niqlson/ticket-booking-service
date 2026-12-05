# 01 — Spec

## Step goal
Turn my intent and answers into `docs/lab-3/spec.md` (Goal, Scenarios, Design, AC1–AC13, Non-goals) before any code. Covers the input for all Lab 3 ACs.

## My input (verbatim)

Prompt 1:
> Lab 3, branch feat/lab3. Course files: ../materials/definition-of-done/dod-with-ai.pdf, ../labs/lab-3/task.md

Prompt 2 (intent paragraph, hand-written, answer 0 below):
> Please make sure that unit tests fully cover Booking service, integration tests must run on real db, and e2e must be run on real built app over http. Please add a command that starts the db and runs all test levels, plus separate command for stryker mutation tests. After all tests pass green, lab 3 counts as done, and every surviving mutant should be classified in the report.

## AI questions and my answers (verbatim)

### Questions (asked after prompt 1; answered by prompt 2)

> **A. Your input (no default)**
>
> 0. **Intent paragraph.** 2–3 sentences in your own words: what Lab 3 delivers and when it counts as done.
> 1. **ADR 0006.** Which options did you really consider for the mutation tool, the E2E approach, or both, and why? Options I see:
>    - Mutation: StrykerJS with the Jest runner, or nothing else realistic for TS/Jest.
>    - E2E: (a) start the built `dist/main.js` as a real process; (b) run the app in a Docker container, which needs a Dockerfile we don't have; (c) keep the in-process Nest app over the network (supertest-style).
>
> **B. Test levels and the one command**
>
> 2. **Unit module, covered completely.** *Suggested:* `src/bookings/bookings.service.ts`, the hold/confirm/cancel/expiry logic, which is the business core. Its dependencies are fakes, plus a fake clock. Requirement: 100% lines and branches from unit tests alone, enforced by a Jest coverage threshold inside `npm run check`. The new tests go in `test/unit/`.
> 3. **Integration.** *Suggested:* the existing `test/db/*.db.spec.ts` count as the integration level, unchanged. No existing files move, so the Lab 2 links stay valid. `checks.md` will document which file belongs to which level.
> 4. **E2E.** *Suggested:* option (a). Make a throwaway DB, migrate, seed, start `node dist/main.js` on a free port, and wait for `/health`. Then drive F1–F5 over real HTTP, including expiry with `HOLD_TTL_SECONDS=2` and two users on one seat. Stop the process at the end. Files: `test/e2e/*.e2e.spec.ts` with their own Jest config.
> 5. **One command.** *Suggested:* `npm run test:all`. It runs `db:up` (Docker Compose `--wait`), then unit/no-DB, then integration, then E2E, and stops at the first failure. Migrations run per throwaway database, as now. The container keeps running afterwards. There's no Makefile; the DoD allows `npm run` for Node.
> 6. **Coverage of critical logic.** *Suggested:* `test:all` also writes a combined coverage report (unit plus integration), with branch thresholds of at least 90% on `src/bookings/**` and `src/infra/prisma/{retry,db-errors}.ts`. Alternative: report only, no threshold.
>
> **C. Mutation testing and audit**
>
> 7. **Mutation scope.** *Suggested:* StrykerJS, run with `npm run mutation` (not in `check`, because it's slow). It mutates `bookings.service.ts`, `hold-booking.pipe.ts`, `infra/prisma/retry.ts`, `infra/prisma/db-errors.ts` and `common/errors/all-exceptions.filter.ts`, and runs only the no-DB suite. The Prisma repositories are left out: their mutants would need the DB suite, which costs minutes per run. That exclusion gets written down with its reason. Alternative: include the repositories and run the DB suite too.
> 8. **Threshold.** *Suggested:* the first run is report-only. After the tests are strengthened, set Stryker's `break` to the score you reach (e.g. ≥ 85%) so it can't fall back.
> 9. **Mutation report.** *Suggested:* `docs/lab-3/mutation-report.md` with the score before and after, and every surviving mutant classified as real gap / equivalent / acceptable, each with a one-line reason. The HTML report stays out of git.
> 10. **Audit, top-3 green tests that miss real bugs.** *Suggested:* `docs/lab-3/audit.md`. Each item shows a concrete bug (a small diff, taken from a survivor or from review), proof that the suite stays green with it, the strengthening test commit, and proof that the new test fails against the bug.
>
> **D. Docs and scope**
>
> 11. **Docs.** *Suggested:* update `checks.md` (levels, `test:all`, `mutation`, coverage) and `README.md`. `ARCHITECTURE.md` changes only if structure changes. `DEFENSE.md` stays yours, and `mutation-report.md` is there for you to link.
> 12. **Non-goals.** *Suggested:* CI (a later lab), load or performance tests, mutating the Prisma repositories (unless you pick that in Q7), and contract tests against external services (there are none).

### My answers
> 0. Please make sure that unit tests fully cover Booking service, integration tests must run on real db, and e2e must be run on real built app over http. Please add a command that starts the db and runs all test levels, plus separate command for stryker mutation tests. After all tests pass green, lab 3 counts as done, and every surviving mutant should be classified in the report.
>
> 1. For mutation testing stryker is great pick because I think it is the best option for typescript and jest. pit is for java and mutmut and cosmic-ray are for python, so they are not good choices.
>
> For e2e chose option a, this is where built app runs as a separate process. I thought about b but it is one of the main tasks for lab4, so doing it now felt like too soon. c would run in the same process as tests, which is basically what my integration tests already do. With a tests would run on real build on a live port over http, and that's kind of the whole point of e2e.
>
> 2-12: default.

## AI result
- `docs/lab-3/spec.md` — commit `0727b13` (`docs: add lab 3 spec`), 850 words by `wc -w` (the table markup counts), trimmed from 890 before the commit.
- Two ADRs instead of the one I called "ADR 0006" in question 1: the mutation tool and the E2E approach are separate decisions (AC12). Numbers are not in the spec; they continue from 0005.
- Assumptions not stated by me, to confirm at review:
  - AC numbering restarts at AC1, as in Labs 1 and 2.
  - `test:unit` is a separate Jest run over `test/unit/` only, so the 100% threshold counts unit tests alone, and `check` runs it next to `npm test`.
  - Merged coverage (unit and integration) in `test:all` needs Jest `projects` or a coverage merge step; the spec leaves the mechanism open.
  - E2E does not count towards coverage, because the built process is not instrumented.
  - The existing in-process HTTP tests on fakes in `test/*.spec.ts` stay where they are; they are not one of the three named levels.
  - The mutation `break` value is set only after the strengthening step (AC10), so the first run is report-only. I wrote "at least 85%" into AC10 from the question's example; see feedback below.

## My feedback (verbatim)
> Look at ac10, the percentage there is just an example, don't make it hard minimum. Use the score that we really reach so it wont drop later.

| # | What was wrong (against which spec item) | Fix | Commit |
| - | ---------------------------------------- | --- | ------ |
| 1 | AC10 turned the example "≥ 85%" from question 8 into a fixed minimum, which was not my requirement | AC10 now says the `break` value is the score the final run really reached, with no fixed minimum, and a lower score makes `npm run mutation` exit non-zero | `8d229dd` |
