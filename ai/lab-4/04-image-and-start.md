# 04 — Docker image and container start sequence

## Step goal
An image that migrates its own database at start, the same on staging and prod. Covers AC5 and AC6.

## My input (verbatim)
None beyond the spec (answer 8 in [01-spec.md](01-spec.md)).

## AI questions and my answers (verbatim)
None.

## AI result
- `src/start.ts` (the image's `CMD`). In order:
  1. `runSchemaMigrations`: `prisma migrate deploy`, with `options=-c lock_timeout=5s` in the URL.
  2. `runDataMigrations`: `prisma/data-migrations/*.sql`, each in a transaction with its row in the new `data_migrations` table, under an advisory lock.
  3. `bootstrap()` (moved out of `main.ts`, which still runs the app alone).
  4. `createIndexes` in the background: one `CREATE INDEX CONCURRENTLY IF NOT EXISTS` per file. An invalid leftover is dropped first, and only one instance builds (`pg_try_advisory_lock`). A failure is only logged.
- New Prisma migration `20261205120000_data_migrations`, written by hand: `prisma migrate dev` refuses to run non-interactively. A diff of a migrated database against the schema shows only the existing partial-index normalization, nothing about the new table. ER diagram updated in the same commit.
- `Dockerfile` (multi-stage, `node:24-slim` plus OpenSSL, `npm prune --omit=dev`, user `node`, `GIT_SHA` build arg) and `.dockerignore`.
- Tests:
  - `test/db/startup-steps.db.spec.ts` (9 tests): an empty database is migrated and a second run is a no-op. With `events` locked, a migration that alters it fails with "lock timeout" in well under 20 s. Data files run once, in order, and a failing file rolls back. Indexes: valid builds, a failing file is logged, a non-concurrent statement is rejected, an invalid index is rebuilt, and the step skips while the lock is held.
  - `test/e2e/container-start.e2e.spec.ts`: `dist/start.js` on an empty database. The logs show schema → data → listening → indexes. A broken index does not stop the app, there is no seed (`/events` is `[]`), and a restart applies nothing. A failing data migration exits 1 before listening.
- Seen to fail: without `withLockTimeout` the lock test hangs until its timeout; without the invalid-index drop the rebuild test fails.
- Found while checking the image by hand, not by a test:
  1. The first image crashed at start with `Cannot find module .../internal/class.ts`. `prisma generate` ran in `npm ci` before `tsconfig.json` was copied in, so it chose `.ts` imports. Fixed by copying the tsconfig files first.
  2. Prisma warned that it could not detect OpenSSL. TLS to Neon needs it, so it is now installed in the base stage.
- Existing tests that list every table (`harness.db.spec.ts`) and every time column (`time-zone.db.spec.ts`) now include `data_migrations`.
- `test:coverage` timed out in `bookings-api.db.spec.ts` at Jest's 5 s default. `testTimeout` is a global option, so the 60 s in `jest.db.config.js` never applied inside `projects`. It is now set at the top level of `jest.coverage.config.js`, after which 325 tests pass and the thresholds hold.
- Verified: `docker build` works. On a fresh database `/ready` answers in 3 s and `/version` returns the commit. `id -un` is `node`; there is no `src/`, `test/` or `.env` in `/app`. The image is about 590 MB.
- Commit `c17f5e7` (`feat(infra): add the Docker image and the container start sequence`).
- Open point: ADR 0007 says to revisit if Lab 4 adds a Dockerfile (E2E in the container). E2E still runs `dist/*.js` as a process; the container is covered by the `docker` CI job instead. Not changed, as it is not in the spec.

## My feedback (verbatim)
