# 01 — Spec

## Step goal
Turn my intent and answers into `docs/lab-4/spec.md` (Goal, Scenarios, Design, AC1–AC12, Non-goals) before any code. Covers the input for all Lab 4 ACs.

## My input (verbatim)

Prompt 1:
> Lab 4, branch feat/lab4. Course files: ../materials/definition-of-done/dod-with-ai.pdf, ../labs/lab-4/task.md

Prompt 2 (intent paragraph, hand-written, and answers to the questions below):
> In this lab, the full ci/cd workflow should be implemented, starting from checks on CI: formatting, lint, types, build, all tests, and conventional commits, and finishing with the CD workflow too, so the app is deployed automatically when a merge to main happens. Moreover, merging into main should be impossible without green CI.
>
> 5 and 12: I am choosing Render because I have used it before, so I am quite familiar with it. It also doesn't require a card to start, and the free tier is generous. I also considered Fly.io, but it requires a card. My own VM would give me too much extra work that is not required for this lab. Check that Render's free tier supports the health-check gated switch.
>
> 4: I'll set up the branch protection myself in the GitHub UI, give me the exact settings.
>
> 1-3, 6-11: default.

## AI questions and my answers (verbatim)

### Questions (asked after prompt 1; answered by prompt 2)

> **CI**
> 1. **CI platform?** Default: GitHub Actions.
> 2. **What CI runs on a PR?** Default: three jobs.
>    - **`check`:** Prettier, ESLint, typecheck, depcruise, `prisma validate`, Jest, `test:unit` and build.
>    - **`db`:** `test:coverage` and `test:e2e` against a Postgres 17 service container. This runner database is throwaway, not staging.
>    - **`docker`:** builds the image, then starts it next to a Postgres container. It checks that migrations run at start and that `/health` and `/version` answer.
>
>    Stryker stays out of CI (about 8 minutes) and remains a local command.
> 3. **How is Conventional Commits checked?** Default: commitlint (`@commitlint/config-conventional`), limited to our types and scopes (`events, bookings, infra, ai, deps, hooks`). CI checks every commit in the PR. I'd also add a local `commit-msg` hook in `.githooks/`, in line with the existing hooks.
> 4. **Merge policy on `main`?** Default: a branch ruleset with these settings:
>    - changes reach `main` only through a PR
>    - all CI jobs plus commitlint are required checks
>    - the branch must be up to date
>    - no force-push or deletion
>    - no bypass, not even for you as admin
>    - 0 required approvals (it's a solo repo)
>    - merge commits, as in PRs 1–3
>
>    Changing repo settings needs your explicit yes. I can apply it with `gh api` and save the JSON in the repo, or you can click it in the UI.
>
> **CD**
> 5. **Staging host?** This choice matters most. It needs to run a Docker image, have a public URL, let Actions deploy without SSH and support "no traffic until ready".
>    - **(a) Fly.io.** Explicit `strategy = "bluegreen"` gated on a health check. Actions deploys with `flyctl deploy` and an API token. Needs a credit card, small apps cost about $0–2/month.
>    - **(b) Render.** Free web service, deployed from an image in GitHub Container Registry (GHCR) via a deploy hook. Its zero-downtime swap depends on the health-check path, and I need to confirm the free tier supports that. Free instances sleep after 15 minutes idle (cold start about 1 minute).
>    - **(c) Your own VM.** A tool there (e.g. Watchtower) pulls each new image from GHCR, so Actions never connects to the machine. Blue-green would be hand-built with Caddy or nginx.
>    - Default: (a), unless you'd rather not add a card. Then (b). Do you already have an account on any of these?
> 6. **Staging database?** Default: Neon free Postgres, which doesn't expire. Fly Postgres or Render Postgres are the alternatives (Render's free database expires after 30 days, and Lab 5 still needs this staging). Only the platform holds `DATABASE_URL`, never GitHub.
> 7. **CD flow?** Default:
>    1. A push to `main` runs the full CI again.
>    2. Once it's green, Actions builds the image with build arg `GIT_SHA=${{ github.sha }}` and pushes it to GHCR as `:<sha>`.
>    3. Actions triggers the deploy.
>    4. Actions polls the public `/version` until it returns that SHA, and the run fails after about 5 minutes otherwise.
>
>    That last step is the proof of a real deploy.
>
> **Migrations and blue-green**
> 8. **Container start sequence?** Default:
>    1. `prisma migrate deploy` applies schema migrations with a short `lock_timeout`.
>    2. Data migrations follow as a separate, idempotent, batched step (there are none yet, so the mechanism only).
>    3. The app starts.
>    4. Index creation is its own step, `CREATE INDEX CONCURRENTLY IF NOT EXISTS` from `prisma/indexes/`. It runs after the app is up, outside the startup timeout, so a slow index can't cause a timeout → crash → restart loop.
>    5. Seeding is separate. `npm run db:seed` is run once by hand on staging, never at start.
>
>    Staging and prod use the same entrypoint.
> 9. **Readiness?** Default: add `GET /ready`, which checks the database and returns 503 until migrations and the connection are OK. The platform health check that gates traffic uses `/ready`. `/health` stays liveness-only and never touches the database, as the standards require.
> 10. **`/version` format?** Default: `GET /version` returns `{"sha":"<40-char commit SHA>"}`, read from `GIT_SHA` baked into the image. Outside a built image it returns `"unknown"`.
>
> **Audit and docs**
> 11. **Audit: how to show CI failing on purpose?** Default: throwaway branches, each with its own PR, closed without merging and linked in `docs/lab-4/audit.md`. One each for a formatting error, a lint error, a failing test and a bad commit message. Each shows red CI and the blocked merge button. Pushing and opening those PRs needs your go-ahead. I'll ask again when we get there.
> 12. **ADRs?** Default:
>     - **0008:** GitHub Actions as the CI.
>     - **0009:** the staging host and database.
>     - **0010:** migrations at container start, split into schema, data and indexes.
>
>     Commitlint goes inside 0008 rather than its own ADR. List only the options you really weighed. For 0009, tell me which of 5a–c you actually considered and why.
>
> **Non-goals (default):** no production environment (Lab 5 uses `/version`), no rollback automation, no Stryker in CI, no load tests.

### Follow-up question (asked after prompt 2)

> Commitlint will check scopes against an allowed list. Your history on main also uses the scopes adr (3 commits) and lab-1/lab-2/lab-3 (13 commits, e.g. "docs(lab-3): add DEFENSE.md"), which are not in the CLAUDE.md list (events, bookings, infra, ai, deps, hooks). Which scopes should commitlint accept?

My answer:
> CLAUDE.md list + adr + lab-N (Recommended)

## AI result

Checked Render's docs for the free tier (deploys, health-checks, free, deploy-hooks pages):

- All web services redeploy with zero downtime unless a persistent disk is attached, and free services cannot attach one. With an HTTP health-check path, Render does not route traffic to the new instance until it passes; if it never passes within 15 minutes the deploy is cancelled and the old instance keeps serving.
- No page says health checks are paid-only; the free page's list of unsupported features (scaling, persistent disks, edge caching, one-off jobs, shell) does not include them. Not stated explicitly either, so AC10 requires confirming it in the dashboard.
- Image-backed services are deployed with a deploy hook; `imgURL` picks the tag and must match the service's image path.
- The pre-deploy command is paid-only, so migrations cannot use it on free. They run at container start, which the task requires anyway.
- Free web services spin down after 15 minutes idle (about 1 minute to wake), 750 instance hours per month. The deploy job polls for 10 minutes rather than 5 to allow for a cold start.

- `docs/lab-4/spec.md`: commit `3b8e2ae` (`docs: add lab 4 spec`), 879 words by `wc -w` (Lab 3's spec is 889).
- Assumptions not stated by me, to confirm at review:
  - Job names `check`, `db-tests`, `docker`, `commitlint`; they become the required checks in the ruleset, so renaming one later means changing the ruleset too.
  - The `docker` job also checks `/ready`, not only `/health` and `/version`.
  - `lock_timeout` is 5 seconds; "short" in question 8 had no number.
  - The deploy job polls for 10 minutes instead of the 5 in question 7, because of the free tier's cold start (see above).
  - Commitlint runs on PRs only: the merge commits GitHub writes on `main` are ignored by commitlint anyway, and every other commit on `main` arrives through a checked PR.
  - AC9 asks for `GET /events` to return the seeded events, so staging must be seeded by hand once.
  - AC10 is proved by polling `/version` during a deploy and logging every response.

## My feedback (verbatim)
> Approve spec

No changes to the spec.
