# ADR 0011: Render's health check on /health, not /ready

- Status: Accepted
- Date: 2026-12-05

## Context and problem statement

[ADR 0009](0009-render-and-neon-for-staging.md) and [ADR 0010](0010-migrations-at-container-start.md) set Render's health-check path to `/ready`, which answers 200 only while the database answers. But Render keeps running the health check after a deploy, and it restarts a running instance that keeps failing it (the author's reason for this change). During a database outage every instance fails `/ready`, Render restarts them, and a restart cannot bring the database back: a restart loop. Which path should Render check?

## Decision drivers

- An outage of the database must not turn into restarts of healthy app processes.
- A new instance must still take no traffic until its migrations are done (blue-green, the task).
- `/health` never touches the database (coding standards).

## Considered options

1. `/ready`, the database-aware readiness check
2. `/health`, the liveness check

## Decision outcome

Chosen option: **`/health` (2)**, because it does not fail when the database is down, and it still gates a new instance. `src/start.ts` runs the schema and data migrations first, and the app listens only after `PrismaService` has checked the database at start-up. Until then nothing answers on the port, so `/health` fails and Render routes no traffic. If the database is unreachable at start, the new process exits 1, the deploy fails, and the old instance keeps serving.

`/ready` stays as an endpoint for people and monitoring; nothing restarts on it.

### Consequences

Good:

- A database outage leaves the processes running: requests get `503 DB_UNAVAILABLE` and recover by themselves when the database is back, with no restart storm.
- Traffic still moves only to an instance that has migrated and reached the database once.
- A hung process (no answer on `/health`) is still restarted.

Bad:

- Readiness is checked once, at start. An instance that loses the database later still gets traffic and answers 503 until the database is back. With a single free instance there is nowhere else to send it anyway.
- The "ready" meaning now hangs on an ordering in `start.ts` (migrate, check the database, then listen). A change that listens earlier would silently remove the gate. The container-start E2E test checks the order.

Revisit if: Render (or the prod host) gets separate liveness and readiness checks, where `/ready` would gate traffic without causing restarts.

## Pros and cons of the options

### 1. `/ready`

- Good: traffic follows the database state, at start and later.
- Bad: on Render the same check restarts instances, so a database outage becomes a restart loop.

### 2. `/health` (chosen)

- Good: no restarts caused by the database; still gates a new instance through the start order; never touches the database.
- Bad: no readiness signal after start; the gate depends on the start order.
