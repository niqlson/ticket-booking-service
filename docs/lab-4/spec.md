# Lab 4 spec: CI/CD and deployment

## Goal
CI checks formatting, lint, types, the build, all tests and Conventional Commits on every PR, and `main` cannot be merged into without green CI. A merge to `main` deploys the app to a public staging on Render automatically.

## Scenarios
F1–F5 from [Lab 1](../lab-1/spec.md), API from [Lab 2](../lab-2/spec.md), unchanged.
- **D1** A PR with a style, lint, type, test or commit-message violation shows red CI and cannot be merged.
- **D2** A merge to `main` puts that commit on staging with no manual step; `GET /version` there returns its SHA.
- **D3** During a deploy the old version keeps serving until the new one is ready.

## Design
- **CI:** GitHub Actions, `.github/workflows/ci.yml`, on PRs to `main` and pushes to `main`. Jobs: `check` (each script of `npm run check` as its own step, run even after an earlier one failed, so a run shows every failing check; a failed install still stops the job); `db-tests` (`test:coverage`, `test:e2e` against a Postgres 17 service container, a throwaway runner database); `docker` (build the image, start it next to a Postgres container, expect migrations to run, `/health` and `/ready` 200, `/version` = the built SHA); `commitlint` (PRs only, every commit in the PR). Stryker stays local.
- **Commits:** commitlint with `@commitlint/config-conventional`; types `feat fix refactor test docs chore ci perf`; scopes `events bookings infra ai deps hooks adr lab-<N>`. Same config in a local `.githooks/commit-msg`. `CLAUDE.md` and `coding-standards.md` list the same scopes.
- **Merge policy** (set by the author in the GitHub UI, exact settings in `checks.md`): a ruleset on `main`: PR required, 0 approvals, required checks `check`, `db-tests`, `docker`, `commitlint`, branch up to date, no force-push, no deletion, no bypass (admins included); merge commits.
- **Image:** multi-stage `Dockerfile`, Node 24, non-root; holds `dist/`, production dependencies and `prisma/`; build arg `GIT_SHA` baked in as an env variable.
- **Container start** (same entrypoint on staging and prod): 1) schema migrations, `prisma migrate deploy` with `lock_timeout` 5s; 2) data migrations from `prisma/data-migrations/`, ordered, idempotent, each recorded once; 3) the app starts; 4) after it listens, indexes from `prisma/indexes/` with `CREATE INDEX CONCURRENTLY IF NOT EXISTS`, outside the start-up path, a failure logged without stopping the app. Seed is never run at start: `npm run db:seed` by hand.
- **Endpoints:** `GET /version` → `{"sha": "<GIT_SHA>"}` (`"unknown"` when unset). `GET /ready` → 200 when the database answers, 503 otherwise (diagnostics only). `/health` stays liveness only.
- **CD:** a `deploy` job on pushes to `main`, after all CI jobs: push `ghcr.io/niqlson/ticket-booking-service:<sha>`, call the Render deploy hook with `imgURL`, poll `<staging>/version` until it returns `<sha>` (fails after 10 min). The hook URL is a GitHub secret; the runner never gets the staging `DATABASE_URL` and does not use SSH.
- **Staging:** Render free image-backed web service, health-check path `/health` (the app listens only after migrations and the start-up database check, so it gates traffic; `/ready` would make Render restart instances in a loop during a database outage); Neon free Postgres, its URL only in Render's environment.

## Acceptance criteria
- [x] **AC1** On the Lab 4 PR the four CI jobs run and are green; each job runs the scripts named in Design (visible in the workflow file and run logs).
- [x] **AC2** `npx commitlint` rejects `bad message`, an unknown type and an unknown scope, and accepts `docs(lab-4): x` and `fix(infra): x`; the `commit-msg` hook blocks a bad commit locally.
- [x] **AC3** `gh api repos/niqlson/ticket-booking-service/rules/branches/main` shows the PR rule, the four required checks with up-to-date branch, and the non-fast-forward and deletion rules; the ruleset has no bypass actors.
- [x] **AC4** `docs/lab-4/audit.md`: one throwaway PR to `main` from `audit/lab4-broken-ci`, which is `feat/lab4` plus one commit (made with `--no-verify`, as the hooks would block it) that breaks formatting, lint and a test, with a non-conventional message. Its CI is red (`check` with its format, lint and test steps all failing in the same run, `db-tests`, `commitlint`) and merging is blocked; the audit links the PR and run URLs and shows each violation's failure. Closed unmerged.
- [x] **AC5** `docker build --build-arg GIT_SHA=$(git rev-parse HEAD) .` succeeds; the image runs as non-root and contains no `.env`, `src/` or `test/`.
- [x] **AC6** Against an empty database the container applies schema and data migrations before listening; a second start changes nothing; the index step runs after the app listens and its failure does not stop the app (tests or the `docker` job show each).
- [x] **AC7** `GET /version` returns the baked SHA, `"unknown"` without it; `GET /ready` returns 200 with the database up and 503 with it down; `/health` still never touches the database (tests).
- [x] **AC8** A merge to `main` runs CI, then `deploy`, which ends green only when staging `/version` returns the merged SHA; the run URL is in `audit.md`. `ci.yml` contains no staging `DATABASE_URL` and no SSH.
- [x] **AC9** Staging is reachable from the internet: `curl <staging>/version` returns `main`'s HEAD SHA and `GET /events` returns the seeded events. The URL is in `README.md`.
- [ ] **AC10** Evidence is the `deploy` run of the merge of the second Lab 4 PR (the one that brings `audit.md` to `main`): its `wait-for-version.sh` log shows only the old SHA, then only the new one, with no non-2xx answer, which shows that the health check held traffic back on the free tier. The author links that run in a comment on that PR.
- [x] **AC11** ADRs: 0008 GitHub Actions with commitlint; 0009 Render with Neon (Fly.io rejected: needs a card; own VM: work beyond this lab); 0010 migrations at container start split into schema, data and index steps.
- [x] **AC12** `npm run check` exits 0. `README.md`, `checks.md` (CI jobs, merge settings) and `ARCHITECTURE.md` (deployment diagram, start sequence) are updated.
- [x] **AC13** Render's health-check path is `/health`, never `/ready` (`checks.md`, ADR 0011): a new instance answers it only after migrations and the start-up database check (E2E), and it stays 200 with the database down (test).

## Non-goals
Production environment and rollback automation (Lab 5 uses `/version`), Stryker in CI, load and performance tests, a real data migration or new index (only the mechanism).
