# Lab 3 spec: testing at four levels

## Goal
Test the booking logic with unit, integration, E2E and mutation tests. One command starts the database and runs the first three levels; another runs mutation tests. Done when the first is green and every surviving mutant is classified.

## Scenarios
F1–F5 from [Lab 1](../lab-1/spec.md); the API is the one from [Lab 2](../lab-2/spec.md), unchanged.
- **T1** One command gives unit, integration and E2E results, starting the database itself.
- **T2** One command gives a mutation score and the surviving mutants.

## Design
- **Levels:**

| Level | Files | Command | Runs against |
| --- | --- | --- | --- |
| Unit | `test/unit/` | `npm run test:unit` | `BookingsService` with in-memory fakes and a fake clock; no database, no HTTP |
| Integration | `test/db/*.db.spec.ts` (unchanged) | `npm run test:db` | Real PostgreSQL, throwaway database per file, app in the test process |
| E2E | `test/e2e/*.e2e.spec.ts` | `npm run test:e2e` | Real PostgreSQL and the built app (`node dist/main.js`) as a separate process on a free port, HTTP only |

- **Unit module:** `src/bookings/bookings.service.ts`, covered fully by `test/unit/` alone, with a Jest coverage threshold of 100%. `test:unit` is part of `check`.
- **E2E:** the harness builds the app, creates, migrates and seeds a throwaway database, starts the process with a short `HOLD_TTL_SECONDS`, waits for `/health`, and stops it at the end. No Docker image for the app (Lab 4).
- **`npm run test:all`:** `db:up`, then `test:unit`, `test:coverage` and `test:e2e`; stops at the first failing stage and leaves the container running. `test:coverage` runs the no-database tests and `test:db` in one Jest run, so the coverage report is one merged report (unit and integration). No Makefile: npm scripts are the entry points.
- **Coverage:** branch threshold 90% on `src/bookings/**`, `src/infra/prisma/retry.ts` and `src/infra/prisma/db-errors.ts`.
- **Mutation:** StrykerJS with the Jest runner and the TypeScript checker, `npm run mutation`, not part of `check`. It mutates `bookings.service.ts`, `hold-booking.pipe.ts`, `retry.ts`, `db-errors.ts` and `all-exceptions.filter.ts`, and runs only the no-database tests. The Prisma repositories are left out: their mutants need the database suite. The HTML report goes to `reports/`, not committed.
- **Mutation order:** the first run only reports. After the tests are strengthened, Stryker's `break` threshold is set to the score reached.
- **Mutation report:** `docs/lab-3/mutation-report.md`: score before and after, and each surviving mutant as *real gap*, *equivalent* or *acceptable*, with a reason.

## Acceptance criteria
- [ ] **AC1** `npm run test:unit` exits 0 with no database and reports 100% statements, branches, functions and lines for `bookings.service.ts`; it fails if coverage drops. `npm run check` runs it.
- [ ] **AC2** `test/unit/` imports no Nest testing module, Fastify, Prisma or HTTP client (`grep` finds none); every `BookingsService` outcome is tested: each transition, error and idempotent repeat.
- [ ] **AC3** `npm run test:db` exits 0 on real PostgreSQL, including the 20 parallel holds. `docs/standards/checks.md` names the level of each test directory.
- [ ] **AC4** `npm run test:e2e` builds the app and starts `dist/main.js` as a child process against a seeded throwaway database. Over HTTP it drives F1–F5 plus two users on one seat (one `201`, one `409`). It exits 0 and leaves no listening process.
- [ ] **AC5** E2E tests import nothing from `src/` (`grep` finds none), and a test shows the server is another process: its response `X-Request-Id` appears as `processId` in the child's log output.
- [ ] **AC6** On a machine with Docker and the database container stopped, `npm run test:all` starts it, runs all three levels and exits 0. A failing test at any level makes it exit non-zero.
- [ ] **AC7** `test:all` writes a merged coverage report and fails when branch coverage is under 90% on the paths in Design.
- [ ] **AC8** `npm run mutation` runs Stryker on the files in Design with no database, writes the HTML report to `reports/` (in `.gitignore`), and exits 0 at or above its `break` threshold. `check` does not run it.
- [ ] **AC9** `mutation-report.md` gives the score before and after strengthening and lists every surviving mutant of the final run with its class and reason; the listed count equals the survivors in the final run.
- [ ] **AC10** The `break` value in the Stryker config is the score the final run really reached, with no fixed minimum, so a lower score makes `npm run mutation` exit non-zero. History shows the report-only run first and the threshold commit after it.
- [ ] **AC11** `docs/lab-3/audit.md` lists the top-3 cases where green tests missed a real bug. Each has the bug as a diff, proof the old suite stayed green, the strengthening commit, and proof the new test fails on the bug.
- [ ] **AC12** ADRs: Stryker as the mutation tool; built app as a separate process for E2E. Only options really considered, each rejection with a reason (PIT, mutmut, cosmic-ray target Java and Python; Docker is Lab 4; an in-process app is what integration already does).
- [ ] **AC13** `npm run check` exits 0 with no database. `README.md` and `checks.md` describe the levels, `test:all`, `mutation` and coverage.
- [ ] **AC14** Mutants that do not compile are not counted in the score (`@stryker-mutator/typescript-checker`); the report gives how many there are.

## Non-goals
CI (later lab), a Docker image for the app (Lab 4), load and performance tests, mutating the Prisma repositories, contract tests (no external services).
