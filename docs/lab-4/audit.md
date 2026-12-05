# Lab 4 audit: does CI really block a dirty PR?

## 1. The throwaway PR (AC4)

**PR:** [#5 "Audit: deliberately broken CI (do not merge)"](https://github.com/niqlson/ticket-booking-service/pull/5), `audit/lab4-broken-ci` → `main`, closed unmerged on 2026-12-05 at 20:00 UTC. Merge state while it was open: `BLOCKED`.

**The branch** is `feat/lab4` plus one commit, [`aa35acb`](https://github.com/niqlson/ticket-booking-service/commit/aa35acb), with the message `broke some stuff for the CI audit`. `feat/lab4` was merged in later (`52ce9e4`) so that the PR ran the per-step `check` job; the PR diff against `feat/lab4` is still that one commit:

```diff
 // src/health/health.controller.ts
   check(): HealthStatus {
+    const   auditLeftover = "unused"
     return { status: 'ok' };

 // test/health.smoke.spec.ts
-    expect(res.json()).toEqual({ status: 'ok' });
+    expect(res.json()).toEqual({ status: 'healthy' });
```

One line breaks formatting and lint, one assertion breaks a test, and the message has no type. The commit was made with `--no-verify` (and pushed with it), because the `pre-commit`, `commit-msg` and `pre-push` hooks would have blocked it. That is the point of the audit: local hooks can be skipped, the server-side CI cannot.

**Run:** [47562427863](https://github.com/niqlson/ticket-booking-service/actions/runs/47562427863)

| Job | Result | Failing step and output |
| --- | --- | --- |
| [`check`](https://github.com/niqlson/ticket-booking-service/actions/runs/47562427863/job/145806528525) | **failure** | 3 of 8 check steps red in the same run (below) |
| [`db-tests`](https://github.com/niqlson/ticket-booking-service/actions/runs/47562427863/job/145806528392) | **failure** | `npm run test:coverage`: `GET /health (smoke) › returns 200 with {"status":"ok"}`, expected `"healthy"`, received `"ok"`; `Tests: 1 failed, 324 passed, 325 total`. `test:e2e` skipped |
| [`commitlint`](https://github.com/niqlson/ticket-booking-service/actions/runs/47562427863/job/145806528466) | **failure** | `broke some stuff for the CI audit`: `✖ subject may not be empty [subject-empty]`, `✖ type may not be empty [type-empty]`. The other commits of the PR pass, and the merge commit is ignored |
| [`docker`](https://github.com/niqlson/ticket-booking-service/actions/runs/47562427863/job/145806528129) | success | Nothing in the commit breaks the build, the image or the start: as expected |
| `deploy` | skipped | Runs only on a push to `main` |

Steps of the `check` job (each runs even after an earlier one failed, `a0ba66f`):

| Step | Result | Output |
| --- | --- | --- |
| `npm ci` | success | |
| `format:check (Prettier)` | **failure** | `[warn] src/health/health.controller.ts`, `Code style issues found in the above file` |
| `lint (ESLint)` | **failure** | `12:13  error  'auditLeftover' is assigned a value but never used  @typescript-eslint/no-unused-vars` |
| `typecheck (tsc)` | success | |
| `depcruise (dependency-cruiser)` | success | |
| `prisma:validate (Prisma schema)` | success | |
| `test (Jest, no database)` | **failure** | `GET /health (smoke) › returns 200 with {"status":"ok"}`; `Tests: 1 failed, 232 passed, 233 total` |
| `test:unit (unit tests, 100% coverage)` | success | |
| `build (production build)` | success | |

**Merge blocked by the ruleset (AC3).** `gh api repos/niqlson/ticket-booking-service/rules/branches/main` returns `deletion`, `non_fast_forward`, `pull_request` (0 approvals, merge method `merge` only) and `required_status_checks` with `check`, `db-tests`, `docker`, `commitlint` and `strict_required_status_checks_policy: true`. The ruleset `main` is `active` on `~DEFAULT_BRANCH`, with `current_user_can_bypass: never`. Three required checks were red, so the PR could not be merged.

**For comparison (AC1):** on the Lab 4 PR [#4](https://github.com/niqlson/ticket-booking-service/pull/4) all four jobs pass with the same workflow: run [47562103846](https://github.com/niqlson/ticket-booking-service/actions/runs/47562103846) on `520f606` (`check`, `commitlint`, `db-tests`, `docker` green; `deploy` skipped).

## 2. Top-3 discrepancies found in review

| # | What was wrong (against which spec item) | Fix through the spec first | Commits |
| --- | --- | --- | --- |
| 1 | Render's health check was `/ready` (Design: Staging). Render restarts an instance that fails its health check, so a database outage would restart every instance in a loop | Health-check path `/health`, which still gates a new instance because the app listens only after migrations and the start-up database check; new AC13, ADR 0011 | `77ab392`, `f35ffd8`, `29b6d38` |
| 2 | AC4 asked for four separate throwaway PRs, one per violation; the author asked for one PR instead | AC4: one PR with one commit that breaks formatting, lint, a test and the commit convention, made with `--no-verify` | `3879202`, branch commit `aa35acb` |
| 3 | The `check` job ran `npm run check`, which stops at its first failure: the PR would show only the formatting error, and lint and the test would stay hidden (Design: CI) | Each script of `npm run check` is its own step and runs after an earlier failure; AC4 expects all three red in one run | `caa0e0c`, `a0ba66f` |

Trail: [`ai/lab-4/08-health-check-path.md`](../../ai/lab-4/08-health-check-path.md), [`09-audit-branch.md`](../../ai/lab-4/09-audit-branch.md), [`10-independent-check-steps.md`](../../ai/lab-4/10-independent-check-steps.md).

## 3. Still to add

- **AC8:** the run URL of a merge to `main` whose `deploy` job ends green.
- **AC10:** the free-tier health-check setting confirmed in the Render dashboard, and the `wait-for-version.sh` log of a deploy (old SHA, then new SHA, no non-2xx answer).
