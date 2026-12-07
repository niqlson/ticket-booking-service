# ticket-booking-service

HTTP API for booking event seats. A user opens an event, looks at the seat map, picks a seat and holds it for a few minutes while deciding, then confirms the booking or cancels it. The hard part is the invariant behind it: two people never end up with the same seat.

There is no real login. A user is whatever ID comes in the `X-User-Id` header.

## Status: Lab 5 (performance and a library)

The load test, profile and query plans found the real bottlenecks locally ([docs/lab-5/perf-report.md](docs/lab-5/perf-report.md)); the booking rules are now the workspace library `packages/booking-core` with ports for storage, seats, time, the caller and logging, wired with constructor injection ([ADR 0012](docs/adr/0012-booking-core-library-boundary.md), [ADR 0013](docs/adr/0013-booking-core-constructor-injection.md)). Spec: [docs/lab-5/spec.md](docs/lab-5/spec.md).

### Lab 4 (CI/CD and deployment)

Every PR to `main` runs CI (GitHub Actions): format, lint, types, dependency rules, build, unit, integration and E2E tests with coverage thresholds, a Docker image started on an empty database, and Conventional Commits on every commit. A ruleset blocks the merge until all of it is green. A merge to `main` deploys the commit to staging on Render automatically; `GET /version` there returns the deployed commit. Spec: [docs/lab-4/spec.md](docs/lab-4/spec.md); CI jobs, merge settings and staging setup: [docs/standards/checks.md](docs/standards/checks.md#ci).

**Staging:** <https://ticket-booking-service-42by.onrender.com> (`GET /version` returns the deployed commit; a free instance sleeps after 15 idle minutes, so the first request can take about a minute).

Earlier labs: [Lab 3](docs/lab-3/spec.md) tested the application at four levels (unit, integration, E2E, mutation). [Lab 2](docs/lab-2/spec.md) built it: scenarios F1–F5 over HTTP on PostgreSQL, where two users never get the same seat (a row lock plus a partial unique index, [ADR 0004](docs/adr/0004-preventing-double-booking.md)) and every log line of a request carries its `processId`.

## Stack

TypeScript (strict) on Node 24, NestJS with the Fastify adapter, Prisma with PostgreSQL, pino, Jest, StrykerJS, ESLint, Prettier, dependency-cruiser, commitlint; Docker, GitHub Actions, Render. Why these: [ADR 0001](docs/adr/0001-nestjs-fastify.md) (NestJS on Fastify), [ADR 0002](docs/adr/0002-prisma.md) (Prisma), [ADR 0005](docs/adr/0005-postgresql.md) (PostgreSQL), [ADR 0006](docs/adr/0006-stryker-for-mutation-testing.md) (StrykerJS), [ADR 0007](docs/adr/0007-e2e-on-the-built-app.md) (E2E on the built app), [ADR 0008](docs/adr/0008-github-actions-and-commitlint.md) (GitHub Actions, commitlint), [ADR 0009](docs/adr/0009-render-and-neon-for-staging.md) (Render, Neon), [ADR 0010](docs/adr/0010-migrations-at-container-start.md) (migrations at container start), [ADR 0011](docs/adr/0011-render-health-check-on-health.md) (Render's health check on `/health`), [ADR 0014](docs/adr/0014-k6-and-the-measurement-method.md) (k6 and the measurement method).

## Run

Needs Node 24 and Docker.

```bash
npm ci
npm run db:up
export DATABASE_URL=postgresql://postgres:postgres@localhost:55432/ticket_booking
npm run db:migrate
npm run db:seed
npm start
```

`db:up` starts PostgreSQL 17 from `docker-compose.yml` on host port `55432`. `db:seed` builds the project and loads two events with 30 seats each. Configuration comes from environment variables (see `.env.example`); Node does not load `.env` by itself.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | none | PostgreSQL connection string; the app exits at start-up if the database is unreachable |
| `PORT` | `3000` | HTTP port |
| `HOLD_TTL_SECONDS` | `300` | How long a hold lasts |
| `LOG_LEVEL` | `info` | pino level |
| `GIT_SHA` | `unknown` | Commit reported by `GET /version`; the image bakes it in from the `GIT_SHA` build arg |
| `DATA_MIGRATIONS_DIR` | `prisma/data-migrations` | Data migrations the container applies at start (`dist/start.js` only) |
| `INDEXES_DIR` | `prisma/indexes` | Index files the container builds after it listens (`dist/start.js` only) |

### In a container

```bash
docker build --build-arg GIT_SHA=$(git rev-parse HEAD) -t ticket-booking-service .
docker run --rm --network host -e PORT=3000 -e DATABASE_URL=$DATABASE_URL ticket-booking-service
```

The container runs `dist/start.js`: schema migrations (`prisma migrate deploy`, `lock_timeout` 5s), then data migrations from `prisma/data-migrations/`, then the app; once it listens, indexes from `prisma/indexes/` are built with `CREATE INDEX CONCURRENTLY` in the background. It never seeds: run `npm run db:seed` against the database yourself. `npm start` runs `dist/main.js`, the app alone, on a database that is already migrated. Why: [ADR 0010](docs/adr/0010-migrations-at-container-start.md).

Every request needs an `X-User-Id` header, except `GET /health`, `GET /ready` and `GET /version`:

```bash
curl -H 'x-user-id: alice' localhost:3000/events
curl -H 'x-user-id: alice' localhost:3000/events/<eventId>/seats
curl -H 'x-user-id: alice' -H 'content-type: application/json' -d '{"seatId":"<seatId>"}' localhost:3000/bookings
curl -X POST -H 'x-user-id: alice' localhost:3000/bookings/<id>/confirm
curl -X POST -H 'x-user-id: alice' localhost:3000/bookings/<id>/cancel
curl -H 'x-user-id: alice' localhost:3000/bookings/<id>
```

| Endpoint | Success | Errors |
| --- | --- | --- |
| `GET /events`, `GET /events/:eventId/seats` | `200` | `400`, `401`, `404` |
| `POST /bookings {seatId}` | `201` new hold, `200` your own active hold again | `409 SEAT_TAKEN` |
| `POST /bookings/:id/confirm`, `.../cancel`, `GET /bookings/:id` | `200` (repeating a confirm or cancel gives the same `200`) | `403 NOT_OWNER`, `404`, `409 INVALID_STATE`, `409 HOLD_EXPIRED` |
| `GET /health` | `200 {"status":"ok"}`, never queries the database | none |
| `GET /ready` | `200 {"status":"ready"}` while the database answers | `503 {"status":"not ready"}` |
| `GET /version` | `200 {"sha":"<commit>"}` from `GIT_SHA`, `"unknown"` when unset | none |

Errors look like `{"error":{"code","message"},"processId"}`; `401 USER_REQUIRED` means the header is missing, `503 DB_UNAVAILABLE` means the database cannot be reached. The `X-Request-Id` response header is the `processId`; the server always generates it, and a request's own `X-Request-Id` is only logged as `clientRequestId`.

## Checks and tests

```bash
npm run check       # format, lint, typecheck, dependency rules, prisma validate, tests, unit coverage, build: no database
npm run test:all    # starts the database, then unit, merged coverage (unit + integration) and E2E tests
npm run mutation    # Stryker mutation tests, about 8 minutes, no database
```

Performance (Lab 5; needs Docker and `npm run build` first): `npm run perf:seed`, then `npm run load` (k6, exits 1 over a threshold), `npm run profile` (CPU profile, CPU and RSS, database time), `npm run perf:explain` (query plans). Method: [ADR 0014](docs/adr/0014-k6-and-the-measurement-method.md); numbers: [docs/lab-5/perf-report.md](docs/lab-5/perf-report.md).

The levels, each also runnable alone:

| Level | Command | Runs against |
| --- | --- | --- |
| Unit | `npm run test:unit` | `BookingService` of `booking-core` over fakes; 100% coverage required |
| Integration | `npm run test:db` | real PostgreSQL, a throwaway database per file |
| E2E | `npm run test:e2e` | the built app (`dist/main.js`) as a separate process, over HTTP |

`test:all` needs Docker: it runs `npm run db:up` itself, stops at the first failing stage, and fails `test:coverage` under 90% branch coverage on `src/bookings/`, `retry.ts` and `db-errors.ts`. `test:db` includes 20 parallel holds on one seat giving exactly one success. `npm ci` also sets `core.hooksPath` to `.githooks`: pre-commit checks the staged content (format, lint, typecheck), commit-msg runs commitlint, and pre-push runs tests and the build. Details: [docs/standards/checks.md](docs/standards/checks.md).

## Docs

- [docs/lab-5/spec.md](docs/lab-5/spec.md): performance and the `booking-core` library, and its acceptance criteria; [docs/lab-5/perf-report.md](docs/lab-5/perf-report.md): baseline, profile, plans, fix, extraction; [docs/lab-5/audit.md](docs/lab-5/audit.md)
- [docs/lab-4/spec.md](docs/lab-4/spec.md): CI/CD and deployment, and its acceptance criteria; [Lab 3](docs/lab-3/spec.md) tested the application, [Lab 2](docs/lab-2/spec.md) built it ([Lab 1](docs/lab-1/spec.md))
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): modules, interaction, data model, state updates, deployment
- [docs/adr/](docs/adr): architecture decision records
- [docs/standards/](docs/standards): spec and ADR formats, Definition of Done, checks (including CI, merge policy and staging setup), coding standards
- [docs/lab-4/audit.md](docs/lab-4/audit.md): the throwaway PR that CI blocked, the first deploy to staging, staging over the internet, and the top-3 review fixes
- [docs/lab-3/mutation-report.md](docs/lab-3/mutation-report.md): mutation scores and the classified survivors
- [docs/lab-3/audit.md](docs/lab-3/audit.md): three bugs the green tests missed, and the tests that now catch them
- [docs/lab-3/DEFENSE.md](docs/lab-3/DEFENSE.md): defense notes for Lab 3
- [docs/lab-2/audit.md](docs/lab-2/audit.md): top-3 shortcuts, N+1, behavior on failures ([Lab 1 audit](docs/lab-1/audit.md))
- [docs/lab-2/DEFENSE.md](docs/lab-2/DEFENSE.md): defense notes for Lab 2
- [docs/lab-1/DEFENSE.md](docs/lab-1/DEFENSE.md): defense notes for Lab 1
- [ai/lab-1/](ai/lab-1), [ai/lab-2/](ai/lab-2), [ai/lab-3/](ai/lab-3), [ai/lab-4/](ai/lab-4), [ai/lab-5/](ai/lab-5): prompts and feedback log of the work done with AI
