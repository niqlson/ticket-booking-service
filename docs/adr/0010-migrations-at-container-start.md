# ADR 0010: Migrations at container start, in separate schema, data and index steps

- Status: Accepted
- Amended by: [ADR 0011](0011-render-health-check-on-health.md). Render's health-check path is `/health`, not `/ready` as written below.
- Date: 2026-12-05

## Context and problem statement

Staging (and later prod) must migrate its own database: the CI runner has no access to it, and nothing may SSH into the host. The task sets the rules: migrations run when the container starts, by the same mechanism on staging and prod. Structural (blocking) changes, data updates (non-blocking) and seed data are separate. Index creation is its own step, because on a large table it can take an hour, and a migration inside a start-up timeout would loop timeout → crash → restart. How does the container start?

## Decision drivers

- The task's rules above.
- Render's free tier has no pre-deploy command ([ADR 0009](0009-render-and-neon-for-staging.md)).
- `/ready` gates the traffic switch, so anything that must be done before serving has to happen before the app listens.
- Two instances (old and new) can start or run at the same time during a deploy.
- Prisma is already the migration tool ([ADR 0002](0002-prisma.md)).

## Considered options

1. One entry point in the image, `dist/start.js`: schema migrations, data migrations, the app, then indexes in the background
2. Render's pre-deploy command for the migrations
3. Migrations from the CI runner before the deploy
4. Every change, indexes included, as a Prisma migration at start

## Decision outcome

Chosen option: **one entry point in the image (1)**, because it is the only option that fits both the task and the free tier.

1. `prisma migrate deploy` applies the committed schema migrations. The URL carries `options=-c lock_timeout=5s`, so a DDL statement stuck behind a long transaction fails within 5 s instead of queueing every query on that table behind it. Prisma's own advisory lock serializes two instances.
2. Data migrations: each `.sql` file in `prisma/data-migrations/` not yet in the `data_migrations` table runs in one transaction together with its row, in name order, under an advisory lock. A failure rolls back and stops the start.
3. The app listens; `/ready` now answers 200 and Render moves traffic.
4. In the background, each file in `prisma/indexes/` must hold one `CREATE INDEX CONCURRENTLY IF NOT EXISTS`. An invalid leftover of a failed build is dropped and built again. A failure is logged and the app keeps running. A `pg_try_advisory_lock` lets only one instance build.

Seed data is never loaded at start: `npm run db:seed` is run by hand.

### Consequences

Good:

- The same image and the same start on staging and prod. A migration that passed on staging runs the same way on prod.
- A new version takes no traffic before its schema and data are in place, and the old version serves meanwhile.
- A slow index cannot fail the start or cause a restart loop. CONCURRENTLY does not block writes.
- `lock_timeout` is tested (`test/db/startup-steps.db.spec.ts`): with `events` locked, a migration that alters it fails in about 5 s.

Bad:

- The old version keeps serving while the new one migrates. So every schema migration must work with the previous version of the code (expand, then contract in a later release). Nothing enforces this; it is a review rule.
- Prisma does not know the indexes in `prisma/indexes/`: `prisma migrate dev` on a database that has them reports drift. Use that folder only for an index too slow to build inside a migration.
- A data migration runs in one transaction before the app listens, so a large backfill would hold the start back; the folder README asks for small batches.
- The `data_migrations` table is in the Prisma schema only so that `migrate dev` does not see it as drift. The app never reads it.
- The image carries the Prisma CLI and its engines (about 590 MB in total), and needs OpenSSL.
- A failed index is only a log line; nothing alerts on it.

Revisit if: a paid plan with a pre-deploy command is used, or a migration ever needs to run longer than the platform's start-up window.

## Pros and cons of the options

### 1. One entry point in the image (chosen)

- Good: works on the free tier, the same on every environment, gates traffic through `/ready`, keeps indexes out of the start-up path.
- Bad: migration code in the app image, and backward-compatible migrations are a convention only.

### 2. Render's pre-deploy command

- Good: migrations run once per deploy on a separate instance, with a 30-minute limit, before the new version starts.
- Bad: paid plans only. It is also Render-specific, so prod on another host would migrate differently.

### 3. Migrations from the CI runner

- Good: a failed migration fails the pipeline before anything is deployed.
- Bad: the runner would need the staging and prod database URLs, which the task forbids.

### 4. Indexes as Prisma migrations at start

- Good: Prisma knows every index, so there is no drift.
- Bad: `migrate deploy` waits for every migration before the app can listen. A plain `CREATE INDEX` also blocks writes, and `CONCURRENTLY` needs a migration file of its own. Either way, on a large table the build sits in the start-up path, which leads to the timeout → crash → restart loop the task warns about.
