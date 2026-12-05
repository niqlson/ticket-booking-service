# 03 — GET /version and GET /ready

## Step goal
The commit SHA for Lab 5, and a readiness check for Render's traffic switch. Covers AC7.

## My input (verbatim)
None beyond the spec (answers 9 and 10 in [01-spec.md](01-spec.md)).

## AI questions and my answers (verbatim)
None.

## AI result
- `health` module: `VersionController` (`GET /version` → `{"sha": GIT_SHA || "unknown"}`), and `ReadinessController` → `HealthService` → `HealthRepository` (`PrismaHealthRepository`: `SELECT 1`), so the layer and Prisma rules still hold. `/ready` returns 200 `{"status":"ready"}` or 503 `{"status":"not ready"}`; `/health` is unchanged.
- Tests: `test/version-ready.spec.ts` (fake repository; `/health` with the database down never pings it) and `test/db/readiness.db.spec.ts` (real PostgreSQL behind the TCP proxy: 200, then 503 after the cut).
- Seen to fail: with `isReady()` always true, one test in each file fails.
- `README.md` endpoint table and `ARCHITECTURE.md` (module table, diagram) updated.
- Commit `794f067` (`feat(infra): add GET /version and GET /ready`).
- Note: Render polls `/ready`, so each poll writes a request log line and a `db query` line.

## My feedback (verbatim)
