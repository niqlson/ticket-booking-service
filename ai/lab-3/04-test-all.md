# 04 — One command and merged coverage

## Step goal
`npm run test:all` starts the database and runs every level, and a merged coverage report fails under 90% branches on the critical paths (AC6, AC7).

## My input (verbatim)
> Yes, start test:all

Then, after the first attempt was killed:
> Try again

(The scope of this step comes from AC6 and AC7 of the spec.)

## AI questions and my answers (verbatim)
None in this step.

## AI result
- `package.json`: `test:all` = `db:up` → `test:unit` → `test:coverage` → `test:e2e`, chained with `&&`, so it stops at the first failing stage; the container is left running.
- `jest.coverage.config.js`, `npm run test:coverage`: one Jest run over two projects (`no-database`, `database`), so the coverage of the unit and integration levels is one report. Thresholds: 90% branches on `src/bookings/`, `src/infra/prisma/retry.ts` and `src/infra/prisma/db-errors.ts`. E2E is not in it (the built app is another process).
- `jest.typed-transform.js`: the type-aware ts-jest transform from step 02, now shared by the unit and coverage runs. `tsconfig.unit.json` was renamed to `tsconfig.coverage.json` (`git mv`) because both runs use it.
- Commit `cab64af` (`test: add test:all and merged coverage with branch thresholds`).
- A deviation from the spec text: Design says `test:all` runs "the no-database tests, `test:db`, `test:e2e`". The no-database and integration tests are one Jest run (`test:coverage`), because one run is what makes the coverage merged; `test:unit` runs first as its own stage so the 100% unit threshold is enforced there too. `test:db` stays as its own command.
- Verification, real output:
  - `docker compose stop postgres`, then `npm run test:all` → the container was started and waited for (`Healthy`), unit 40 passed, coverage run 25 suites / 230 tests passed, E2E 8 passed, exit 0 (AC6).
  - A failing test added at each level in turn, then removed: unit → exit 1, stopped after the unit stage; integration → exit 1, stopped after the coverage stage (no E2E); E2E → exit 1 (AC6).
  - `npm run test:coverage -- --selectProjects no-database` (integration tests left out) → exit 1: branches 70.31% on `src/bookings/` and 82.92% on `db-errors.ts` are under 90% (AC7).
  - The full run reports `src/bookings/` at 90.62% branches, `db-errors.ts` at 90.24%, `retry.ts` fully covered.
  - `npm run check` → exit 0 (148 + 40 tests); it does not start the database.
- Problems on the way:
  - The first run of `test:coverage` was killed (exit 137) and the project's Postgres container ended up `Exited (255)`; the second run then failed with "Cannot create a test database". The container's log shows no error of its own, so I treated it as an environment problem (the earlier kill most likely took it down), restarted it with `npm run db:up`, and the rerun passed. I did not find a root cause.
  - The coverage run uses the same process `TZ` as `jest.db.config.js` (`Pacific/Kiritimati`) for both projects, because that file sets it when it is loaded. The no-database tests passed under it.
- Findings to keep for the mutation report and audit:
  - `src/bookings/bookings.config.ts` has 33% branch coverage: `holdTtlMsFromEnv` rejecting a value that is not a positive integer is not tested at any level. It is not in the Stryker scope, so it will not show up as a mutant.
  - `src/bookings/` is at 90.62%, only just over its threshold.
- Assumptions, to confirm at review:
  - The 90% on `src/bookings/` is aggregated over the folder (Jest directory key), not per file.
  - AC6 and AC7 stay unticked in the spec until the whole lab is verified.

## My feedback (verbatim)
> First of all, change the spec wording so it matches the merged coverage run. Also, it would be great to add a test for invalid HOLD_TTL_SECONDS check. You can go with Stryker after.

| # | What was wrong (against which spec item) | Fix | Commit |
| - | ---------------------------------------- | --- | ------ |
| 1 | Design described `test:all` as "no-database tests, `test:db`, `test:e2e`", but it runs `test:unit`, `test:coverage` (no-database and integration in one Jest run) and `test:e2e`; I had left the spec behind the code and only noted it in this log | Design bullet reworded to the real stages and to why the run is merged | `4cbc794` |
| 2 | AC7 left `holdTtlMsFromEnv` rejecting an invalid `HOLD_TTL_SECONDS` untested at every level (33% branches in `bookings.config.ts`, `src/bookings/` at 90.62%) | `test/unit/bookings.config.spec.ts`: default, empty, valid values, and eight invalid ones with the exact message; run against five broken copies of the function, each failed (2, 5, 8, 2 and 1 tests). `bookings.config.ts` is now fully covered; merged run 244 tests, exit 0 | `2f1b464` |
