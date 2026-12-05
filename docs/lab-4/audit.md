# Lab 4 audit: CI blocks a dirty PR, CD deploys main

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
| 1 | AC13 (Design: Staging): Render's health check was `/ready`. Render restarts an instance that fails its health check, so a database outage would restart every instance in a loop | Health-check path `/health`, which still gates a new instance because the app listens only after migrations and the start-up database check; new AC13, ADR 0011 | `77ab392` (spec), `f35ffd8` (ADR 0011), `29b6d38` |
| 2 | AC4 (Design: CI): the `check` job ran `npm run check`, which stops at its first failure, so a run would show only the first failing check (for the audit PR, formatting) and hide the rest | Each script of `npm run check` is its own step and runs even after an earlier one failed; AC4 expects the format, lint and test steps red in one run | `caa0e0c` (spec), `a0ba66f` |
| 3 | AC10: the poll log of a deploy was to be in `audit.md`, but the deploy that shows the switch is the merge that brings `audit.md` to `main`, so the evidence cannot be in this file | AC10: the evidence is the `deploy` run of the second PR's merge, linked by the author in a comment on that PR | `6d1e66a` |

Trail: [`ai/lab-4/08-health-check-path.md`](../../ai/lab-4/08-health-check-path.md), [`10-independent-check-steps.md`](../../ai/lab-4/10-independent-check-steps.md), [`12-deploy-evidence.md`](../../ai/lab-4/12-deploy-evidence.md). The same three are in [DEFENSE.md](DEFENSE.md).

## 3. A merge to `main` deploys (AC8)

**Merge:** PR [#4](https://github.com/niqlson/ticket-booking-service/pull/4) merged on 2026-12-05 at 20:17:31 UTC as merge commit [`c5fd612`](https://github.com/niqlson/ticket-booking-service/commit/c5fd6123f99c39062468853a30142cd1a8377c8d). **Run:** [47564533120](https://github.com/niqlson/ticket-booking-service/actions/runs/47564533120) (event `push`, branch `main`).

| Attempt | Jobs | `deploy` |
| --- | --- | --- |
| 1 | `check`, `db-tests`, `docker` green; `commitlint` skipped (PRs only) | [**failure**](https://github.com/niqlson/ticket-booking-service/actions/runs/47564533120/job/145813596768), as designed: it pushed `:c5fd612` and `:latest`, then stopped with `Set the RENDER_DEPLOY_HOOK_URL secret and the STAGING_URL variable (docs/standards/checks.md, Staging), then re-run this job. The image is pushed.` |
| 2 (re-run of `deploy`) | same | [**success**](https://github.com/niqlson/ticket-booking-service/actions/runs/47564533120/job/145819945146), 20:39:39–20:40:50 UTC |

Between the attempts the author did the staging setup in [`checks.md`](../standards/checks.md#staging): Neon, the Render service (health-check path `/health`), the public GHCR package, the hook secret and the `STAGING_URL` variable, and the seed.

Log of attempt 2, abridged:

```text
--tag ghcr.io/niqlson/ticket-booking-service:c5fd6123f99c39062468853a30142cd1a8377c8d --tag ghcr.io/niqlson/ticket-booking-service:latest --push .
pushing manifest for ghcr.io/niqlson/ticket-booking-service:c5fd6123f99c39062468853a30142cd1a8377c8d@sha256:0eb9e0d24c5b8bc2a3efda3b6d21b77d23f7bdb696723c969d5f0119eeb220ca
HOOK: ***
Render deploy hook answered 200
20:40:44 200 c5fd6123f99c39062468853a30142cd1a8377c8d
OK: https://ticket-booking-service-42by.onrender.com serves c5fd6123f99c39062468853a30142cd1a8377c8d after 1 polls (0 non-2xx)
```

GitHub recorded the deployment to the `staging` environment (state `success`, URL `https://ticket-booking-service-42by.onrender.com`).

**What this run does not show.** The first poll already returned the merged SHA. Before attempt 1 there was no image in GHCR, so the Render service was created from the image attempt 1 pushed, which is this commit. The run proves that staging serves the merged commit with no manual step after the one-time setup. It does not show a switch from an older version to a newer one; that is AC10.

**No staging database and no SSH on the runner.** The only `DATABASE_URL` values in `.github/workflows/ci.yml` point at the runner's own service container (`localhost:55432`, in `TEST_DATABASE_URL` and the `docker` job). The staging connection string exists only in Render's environment. The only secret is the deploy hook URL, which is masked in the log (`HOOK: ***`). There is no SSH step.

## 4. Staging is reachable from the internet (AC9)

URL: <https://ticket-booking-service-42by.onrender.com> (also in [README.md](../../README.md)). Checked from a developer machine at 2026-12-05 20:47:53 UTC, when `main` was at `c5fd612`:

```text
$ curl https://ticket-booking-service-42by.onrender.com/version
{"sha":"c5fd6123f99c39062468853a30142cd1a8377c8d"}        200
$ curl https://ticket-booking-service-42by.onrender.com/health
{"status":"ok"}                                            200
$ curl https://ticket-booking-service-42by.onrender.com/ready
{"status":"ready"}                                         200
$ curl -H 'x-user-id: audit' https://ticket-booking-service-42by.onrender.com/events
[{"id":"00000001-0000-4000-8000-000000000001","name":"Jazz Night","startsAt":"2027-03-12T19:00:00.000Z"},
 {"id":"00000001-0000-4000-8000-000000000002","name":"Symphony Evening","startsAt":"2027-04-02T18:30:00.000Z"}]   200
```

`/version` is `main`'s HEAD, and `/events` returns the two seeded events.

## 5. Health-check-gated switch (AC10)

The evidence is the `deploy` run of the merge of the PR that brings this file to `main`: its `wait-for-version.sh` log, old SHA first, then the new one. It cannot be in this file, so the author links it in a comment on that PR.
