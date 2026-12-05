# 08 — Render's health check on /health

## Step goal
Fix the health-check path after review. Covers AC13 (new). The spec's Design (Endpoints, Staging) changed first.

## My input (verbatim)
> In current docs, it is said to use '/ready' as the health check for Render. The problem is that it causes a restart loop when the database is down. Update the docs so that the '/health' endpoint must be used instead.

## AI questions and my answers (verbatim)
None.

## AI result
- Agreed with the reason, and checked that `/health` still gates a new instance. `src/start.ts` listens only after the schema and data migrations and `PrismaService`'s start-up `SELECT now()`. Until then the port is closed and `/health` fails. With the database down at start the process exits 1 and the old instance keeps serving.
- Spec first: `77ab392`. Design: `/ready` is for diagnostics only, and Staging's health-check path is `/health`, with the reason. New criterion **AC13**. 939 words (it was 879).
- `f35ffd8`: new [ADR 0011](../../docs/adr/0011-render-health-check-on-health.md) (`/ready` against `/health`). The standards forbid rewriting an accepted ADR, so 0009 and 0010 get an "Amended by: ADR 0011" line instead of a rewrite.
- `29b6d38`: `checks.md` (Render step 3: `/health`, not `/ready`, and why), `ARCHITECTURE.md` (module table, both deployment diagrams, text, ADR link), README ADR list. Also the comments in `start.ts` (keep the order: migrate, check the database, then listen), `ReadinessController` and the deploy job. The tests that cover AC13 name it: `/health` stays 200 with the database down (`test/version-ready.spec.ts`), and the app listens only after the migrations (`test/e2e/container-start.e2e.spec.ts`).
- `/ready` stays as an endpoint and is still checked by the `docker` CI job; nothing restarts on it.

## My feedback (verbatim)
