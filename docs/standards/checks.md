# Checks

Everything runs from `package.json` scripts. There is no Makefile: the scripts already are the entry points.

```bash
npm run check
```

`check` runs the rows below in this order and stops at the first failure. It needs no database.

| Script | Tool | What it enforces |
| --- | --- | --- |
| `format:check` | Prettier | Code and config formatting (`npm run format` fixes it). Markdown, the lockfile and generated code are skipped |
| `lint` | ESLint, typescript-eslint type-checked rules | No unused variables, no floating promises, no unsafe `any` |
| `typecheck` | `tsc --noEmit`, strict | Types compile, including tests and config |
| `depcruise` | dependency-cruiser, `.dependency-cruiser.cjs`, over `src` and `packages/booking-core/src` | Layer and module rules, no cycles, no devDependencies in `src/`, the library imports nothing outside itself and is used by its package name only (rules: [ARCHITECTURE.md](../ARCHITECTURE.md#principles)) |
| `prisma:validate` | Prisma | `prisma/schema.prisma` is valid |
| `test` | Jest | Every test that needs no database or build: the unit tests, the smoke test, the prototype API tests, the logging tests, `/version` and `/ready` on a fake repository, the commitlint config, and `test/dependency-rules.spec.ts`: it runs the dependency-cruiser config on a throwaway project and requires every rule to fire on a file that breaks it |
| `test:unit` | Jest, coverage | `test/unit/` and `packages/booking-core/test/` alone, with 100% statements, branches, functions and lines on `packages/booking-core/src/booking-service.ts` (the unit module). A type-aware compile is used here, see [Coverage](#coverage) |
| `build` | `npm run build --workspace booking-core`, then `tsc -p tsconfig.build.json` | The library emits its `.d.ts` files and the production build compiles against it |

## Test levels

| Level | Where | Command | Runs against |
| --- | --- | --- | --- |
| Unit | `packages/booking-core/test/`, `test/unit/` | `npm run test:unit` (also in `check`) | `BookingService` of `booking-core` over in-memory fakes and a fake clock: no Nest container, HTTP or database |
| Integration | `test/db/*.db.spec.ts` | `npm run test:db` | Real PostgreSQL, one throwaway database per file, the app inside the test process |
| E2E | `test/e2e/*.e2e.spec.ts` | `npm run test:e2e` | Real PostgreSQL and the built app (`node dist/main.js`) as a separate process, HTTP only ([ADR 0007](../adr/0007-e2e-on-the-built-app.md)) |

The other tests in `test/*.spec.ts` (the prototype API on in-memory fakes, the filter, the logging hooks, the error classifiers, retry, the dependency rules) run in `npm test` and `check`, and belong to none of the three named levels: they are small tests of one part, some of them over a Nest app with fakes.

### One command

```bash
npm run test:all
```

`test:all` starts the database (`db:up`, which also starts a stopped container), then runs `test:unit`, `test:coverage` and `test:e2e`, and stops at the first stage that fails. It leaves the container running. `test:coverage` is one Jest run over two projects, the no-database tests and `test:db`, so its coverage report is merged (text in the terminal, `coverage/lcov-report/` for the HTML). `test:e2e` runs `npm run build` first.

### Coverage

`test:coverage` fails when branch coverage is under 90% on `src/bookings/` (the folder as a whole), `src/infra/prisma/retry.ts` or `src/infra/prisma/db-errors.ts`. `test:unit` and `test:coverage` compile the tests with `tsconfig.coverage.json` (`isolatedModules` off): with it on, TypeScript emits a `typeof X === 'undefined'` branch for every constructor parameter type and Istanbul counts those as uncovered branches of the source. E2E adds nothing to coverage, because the built process is not instrumented.

### Database tests

Not part of `check`, which needs no database.

```bash
npm run db:up
npm run test:db
```

`db:up` starts the Postgres 17 from `docker-compose.yml` on host port `55432`. `test:db` runs `test/**/*.db.spec.ts` with `jest.db.config.js`. Each spec file creates its own throwaway database (`tb_test_<random>`), applies the committed migrations with `prisma migrate deploy`, seeds the fixture, and drops the database when it finishes. The throwaway database is set to `America/Los_Angeles` and the test process runs with `TZ=Pacific/Kiritimati`, so a dependence on either zone fails a test (AC14). The failure tests use a TCP proxy in front of PostgreSQL (`test/helpers/tcp-proxy.ts`) to lose the database in the middle of a request, and a real deadlock between two transactions to prove the retry. `test/startup-failure.spec.ts` (part of `npm test`, no database) builds `main.ts` with `tsc` into `node_modules/.cache/` and runs it against a closed port. `TEST_DATABASE_URL` points the tests at another server (default `postgresql://postgres:postgres@localhost:55432/postgres`). For the development database: `npm run db:migrate`, then `npm run db:seed` (both read `DATABASE_URL`).

## Mutation tests

```bash
npm run mutation
```

StrykerJS with the Jest runner and the TypeScript checker ([ADR 0006](../adr/0006-stryker-for-mutation-testing.md)). It mutates `packages/booking-core/src/booking-service.ts`, `hold-booking.pipe.ts`, `retry.ts`, `db-errors.ts` and `all-exceptions.filter.ts`, runs the tests that need no database, and takes about 8 minutes with one worker. Mutants the compiler rejects are not counted. It exits 1 when the score is under `thresholds.break` in `stryker.config.json`, which is the score the final run reached (100). The HTML report is written to `reports/mutation/mutation.html` and is not committed. The Prisma repositories are not mutated. Not part of `check` because of its time. Results and the classification of the survivors: [docs/lab-3/mutation-report.md](../lab-3/mutation-report.md).

## Performance (Lab 5)

Not part of `check`: they need Docker, a seeded database and minutes of quiet machine. Method and reasons: [ADR 0014](../adr/0014-k6-and-the-measurement-method.md); numbers: [docs/lab-5/perf-report.md](../lab-5/perf-report.md).

```bash
npm run db:up && npm run perf:seed   # database ticket_booking_perf: 50 events, 50,000 seats, 205,000 bookings
npm run build
npm run load                         # k6 (grafana/k6 image): L1 browse mix, L2 sale, L3 hot seats; exit 1 when a threshold is crossed
npm run profile                      # the same scenarios with the V8 CPU profile, /proc CPU and RSS, event-loop delay, pg_stat_statements
npm run perf:explain                 # EXPLAIN (ANALYZE, BUFFERS) of every F1-F5 query
```

`LOAD_LABEL`, `PROFILE_LABEL` and `EXPLAIN_LABEL` write the raw results to `docs/lab-5/runs/<label>/`; without them the output goes to `docs/lab-5/runs/local/` (not committed). `LOAD_RUNS`, `LOAD_WARMUPS`, `LOAD_DURATION`, `LOAD_SCENARIOS` and `RATE_L1`..`RATE_L3` shorten or retune a run.

## Git hooks

Plain scripts in `.githooks/`, enabled by the `prepare` script (`git config core.hooksPath .githooks`), so `npm ci` installs them. No hook manager, no extra dependency.

| Hook | Runs | Judges |
| --- | --- | --- |
| `pre-commit` | `format:check`, `lint`, `typecheck` | The **staged content**: the index is exported to a temporary directory and checked there, so unstaged edits on disk do not matter and the working tree is never touched |
| `pre-push` | `test`, `build` | The working tree |
| `commit-msg` | commitlint, `commitlint.config.js` | The commit message: Conventional Commits with the types and scopes in [coding-standards.md](coding-standards.md#commits) |

A failing hook blocks the commit or push. Do not bypass it with `--no-verify`.

## Not checked

- The integration, E2E and mutation tests (`npm run test:db`, `test:e2e`, `mutation`), and the coverage thresholds of `test:coverage`: they need PostgreSQL or too much time, so neither `check` nor the hooks run them. `npm run test:all` runs the integration and E2E tests and the coverage thresholds; `mutation` is a separate command.
- Markdown formatting and links.
- The coverage thresholds apply only to the paths named in [Coverage](#coverage).

## CI

GitHub Actions, `.github/workflows/ci.yml` ([ADR 0008](../adr/0008-github-actions-and-commitlint.md)). It runs on every PR to `main` and on every push to `main`. The database it uses is a throwaway `postgres:17` service container on the runner; CI never reaches the staging database.

| Job | Runs | Fails when |
| --- | --- | --- |
| `check` | The scripts of `npm run check`, one step each, in the same order. Each runs even after an earlier one failed, so a run shows every failing check; none runs if checkout or `npm ci` failed. Keep the steps in sync with the `check` script | Any row of the table at the top fails |
| `db-tests` | `npm run test:coverage`, `npm run test:e2e` | An integration or E2E test fails, or branch coverage is under its threshold |
| `docker` | `docker build --build-arg GIT_SHA=<sha>`, then the image on an empty database | The image does not build, migrations do not run at start, `/version` does not serve the commit within 90 s, `/health` or `/ready` is not 200, or the container runs as root |
| `commitlint` | `commitlint --from <base> --to <head>` (PRs only) | A commit of the PR breaks Conventional Commits or uses an unknown type or scope |
| `deploy` | Push to `main` only, after `check`, `db-tests` and `docker`: push the image to GHCR, call the Render deploy hook, `scripts/wait-for-version.sh <staging> <sha>` | The hook does not answer 200/202, or staging does not serve the commit within 10 min |

Stryker is not in CI (about 8 minutes); `npm run mutation` stays local.

### Merge policy

Set by the author in the GitHub UI, under Settings → Rules → Rulesets → New branch ruleset. The checks can be picked only after they have run once.

- Name `main`, enforcement **Active**, bypass list **empty** (admins cannot bypass either).
- Target: **Include default branch**.
- **Restrict deletions**, **Block force pushes**.
- **Require a pull request before merging**: 0 required approvals, allowed merge methods **Merge** only.
- **Require status checks to pass**: **Require branches to be up to date before merging**; checks `check`, `db-tests`, `docker`, `commitlint` (source GitHub Actions).
- Nothing else.

Check it with `gh api repos/niqlson/ticket-booking-service/rules/branches/main`.

### Staging

Render free web service and Neon free PostgreSQL ([ADR 0009](../adr/0009-render-and-neon-for-staging.md)). One-time setup, by hand:

1. **Neon:** create a project, then copy the **direct** (not pooled) connection string with `sslmode=require`. `prisma migrate deploy` needs a direct connection.
2. **GHCR:** after the first `deploy` run has pushed `ghcr.io/niqlson/ticket-booking-service`, set the package's visibility to Public. Otherwise Render needs a registry credential.
3. **Render:** New → Web Service → Existing image `ghcr.io/niqlson/ticket-booking-service:latest`, instance type Free. Environment `DATABASE_URL` = the Neon string. Settings → Health Check Path `/health`, **not** `/ready`: Render restarts an instance that fails its health check, so `/ready` would restart every instance in a loop while the database is down ([ADR 0011](../adr/0011-render-health-check-on-health.md)). No disk.
4. **GitHub:** secret `RENDER_DEPLOY_HOOK_URL` (Render → Settings → Deploy Hook) and variable `STAGING_URL` (`https://<service>.onrender.com`, no trailing slash).
5. **Seed once,** from a developer machine: `DATABASE_URL=<neon> npm run db:seed`.

Until steps 3 and 4 are done, `deploy` pushes the image and then fails with a message saying so. Re-run the job when the setup is done.

## Adding a check

Add an npm script, add it to `check`, add a row above, and state in the lab spec which criterion it covers. A check that is not in `check` does not count.
