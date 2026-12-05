# 13 — Verification pass

## Step goal
Re-run the check behind every criterion not yet ticked and tick it on real output. Covers AC2, AC5, AC6, AC7, AC11, AC12 and AC13.

## My input (verbatim)
> We will use feat/lab4 for the second PR too, so move your commits there and delete this branch, please. Then you can run the verification and tick the rest.

## AI questions and my answers (verbatim)
None.

## AI result
- Branch: `feat/lab4` (at `36a8f9f`, an ancestor of `main`'s merge commit `c5fd612`) fast-forwarded to the four commits of step 12, so the commits kept their SHAs and no history was rewritten. `feat/lab4-evidence` deleted; it was never pushed. [12-deploy-evidence.md](12-deploy-evidence.md) names that branch; the commits are now on `feat/lab4`.
- Checks run on `bad7d94`, after `npm ci`:

| AC | Command | Result |
| --- | --- | --- |
| AC2 | `printf '<msg>' \| npx commitlint` | `bad message`, `feature: add a thing`, `fix(api): handle a thing`: exit 1; `docs(lab-4): x`, `fix(infra): x`: exit 0. `.githooks/commit-msg` on `bad message`: exit 1 |
| AC5 | `docker build --build-arg GIT_SHA=$(git rev-parse HEAD) .` | exit 0; in the image: user `node` (uid 1000), `GIT_SHA=bad7d94…`, `/app/.env`, `/app/src`, `/app/test` absent |
| AC6 | `npm run test:db -- test/db/startup-steps.db.spec.ts`, `npm run test:e2e -- test/e2e/container-start.e2e.spec.ts` | 9 and 2 tests passed (plus the `docker` CI job green on PR #4 and on `main`) |
| AC7 | `npm test -- test/version-ready.spec.ts`, `npm run test:db -- test/db/readiness.db.spec.ts` | passed (with the smoke test: 7, and 1) |
| AC11 | read ADRs 0008–0010 | all `Accepted`; 0009 lists Render, Fly.io (needs a card) and an own VM (more work than this lab asks for), and Neon against Render and Fly Postgres |
| AC12 | `npm run check` | exit 0 (233 + 80 tests, no dependency violations); `checks.md` has CI, Merge policy, Staging; `ARCHITECTURE.md` has Deployment and the start sequence; README has the Lab 4 status and the staging URL |
| AC13 | `checks.md`, ADR 0011, `test/version-ready.spec.ts`, `test/e2e/container-start.e2e.spec.ts` | `checks.md` step 3 sets Health Check Path `/health`, not `/ready`; ADR 0011 exists and amends 0009 and 0010; `/health` is 200 with the database down; the app listens only after the migrations |

- `04fc17b`: those seven ticked. AC1–AC9 and AC11–AC13 are now `[x]`. AC10 stays open until the deploy of this PR's merge, linked in a PR comment.
- To confirm: `audit.md` section 3 says the Render service was set up with health-check path `/health`. That comes from the setup steps in `checks.md`, not from the dashboard, which the AI cannot see.

## My feedback (verbatim)
> Yes, it's ／health

Confirms the Render dashboard setting stated in `audit.md` section 3; no change needed.
