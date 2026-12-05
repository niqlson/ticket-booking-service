# ADR 0009: Render for staging, Neon for its database

- Status: Accepted
- Amended by: [ADR 0011](0011-render-health-check-on-health.md). Render's health-check path is `/health`, not `/ready` as written below.
- Date: 2026-12-05

## Context and problem statement

Lab 4 asks for CD: a merge to `main` deploys to a staging that is reachable from the internet. GitHub Actions must not SSH into the machine, the CI runner must not reach the staging database, and the new version must take no traffic until it is ready (blue-green). Where does staging run, and where is its database?

## Decision drivers

- The author has used Render before and knows it (personal driver).
- No credit card is needed to start, and the free tier is generous (the author's reason).
- It must run a Docker image, be deployable without SSH, and route traffic to a new version only after a health check passes.
- The database has to outlive this lab: Lab 5 still needs this staging.
- Not to build more infrastructure than the lab asks for.

## Considered options

Host:

1. Render, a free image-backed web service
2. Fly.io
3. An own virtual machine

Database (once Render was chosen):

1. Neon free PostgreSQL
2. Render free PostgreSQL
3. Fly PostgreSQL

## Decision outcome

Chosen option: **Render (host 1) with Neon (database 1)**, because the author knows Render, it needs no card, and its free web service can deploy an image from GHCR through a deploy hook with traffic gated by a health check. Neon's free database does not expire, unlike Render's.

Flow: the `deploy` job pushes `ghcr.io/niqlson/ticket-booking-service:<sha>` and calls the deploy hook with `imgURL`. Render starts the new container, which migrates itself ([ADR 0010](0010-migrations-at-container-start.md)). Render moves traffic only once `/ready` passes, and the old instance serves until then. The job then polls `/version` until it returns the SHA. Only Render holds `DATABASE_URL`; GitHub holds only the hook URL.

What Render's docs say (read for this decision, 2026-12-05): web services redeploy with zero downtime unless a persistent disk is attached, and free services cannot have one. With an HTTP health-check path, Render routes no traffic to the new instance until it passes, and cancels the deploy after 15 minutes if it never does. The docs do not say explicitly that health checks work on the free tier; they are not in its list of unsupported features. This is checked in the dashboard (spec AC10).

### Consequences

Good:

- No card and no cost.
- Actions never connects to the host: it pushes an image and calls one URL.
- The health check on `/ready` gives the "no traffic until ready" switch without building a proxy.
- The same image runs in the `docker` CI job and on staging.

Bad:

- A free instance spins down after 15 idle minutes and takes about a minute to wake. The first request after a pause is slow, and the deploy job polls for 10 minutes.
- 750 free instance hours a month; the services are suspended when they run out.
- The pre-deploy command is paid-only, so migrations must run in the container at start (which the task asks for anyway).
- Free means one instance, so "blue-green" is one old and one new instance during a deploy, not two permanent environments.
- The GHCR package must be public, or Render needs a registry credential.
- Two providers (Render and Neon) to set up, and the network hop between them adds latency to each query.
- Setting up the Render service, Neon, the secret and the variable is done by hand in two dashboards. It is not in code (no `render.yaml`).

Revisit if: the free tier stops gating traffic on the health check, the cold start gets in the way of Lab 5, or the hours run out.

## Pros and cons of the options

### Host 1. Render (chosen)

- Good: known to the author, no card, image deploys through a hook, health-check-gated zero-downtime deploys, free TLS and a public URL.
- Bad: spin-down and cold start on free, no pre-deploy command on free, configuration in the dashboard.

### Host 2. Fly.io

- Good: an explicit `bluegreen` deploy strategy gated on health checks; `flyctl deploy` from Actions with an API token.
- Bad: needs a credit card, which the author does not want to add.

### Host 3. An own virtual machine

- Good: full control; a pull-based updater (for example Watchtower) avoids SSH from Actions.
- Bad: the server, TLS, the updater and a blue-green proxy would all be built by hand. That is more work than this lab asks for.

### Database 1. Neon (chosen)

- Good: free and it does not expire; standard PostgreSQL over TLS.
- Bad: a second provider; the free compute suspends when idle, so the first query after a pause is slower.

### Database 2. Render PostgreSQL

- Good: same provider and region as the service.
- Bad: the free database expires after 30 days, before Lab 5 is done.

### Database 3. Fly PostgreSQL

- Good: close to a Fly app.
- Bad: goes with Fly.io, which was rejected (needs a card).
