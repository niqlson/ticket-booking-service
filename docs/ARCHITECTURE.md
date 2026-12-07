# Architecture

## Overview

A modular monolith: one NestJS application (Fastify adapter) split into feature modules, each with the same three layers: **controller → service → repository**. PostgreSQL is accessed through Prisma, and only repositories talk to Prisma. There is no authentication: the user is the string in the `X-User-Id` request header.

Lab 1 built `app`, `health` and `infra/prisma` ([lab-1/spec.md](lab-1/spec.md)). Lab 2 ([lab-2/spec.md](lab-2/spec.md)) builds `events` and `bookings` first on in-memory repositories over a static fixture (the prototype), then on PostgreSQL. The Prisma repositories are wired; the in-memory ones now live in `test/fakes/` and serve as test fakes. Lab 3 tested it at four levels. Lab 4 ([lab-4/spec.md](lab-4/spec.md)) adds `GET /ready` and `GET /version`, the Docker image with its start sequence, CI on every PR and CD to a Render staging ([Deployment](#deployment)). Lab 5 ([lab-5/spec.md](lab-5/spec.md)) measures it locally ([lab-5/perf-report.md](lab-5/perf-report.md)) and moves the booking rules into the library `packages/booking-core` ([ADR 0012](adr/0012-booking-core-library-boundary.md)).

## Modules

| Module | Responsibility | Depends on |
| --- | --- | --- |
| `app` (`main.ts`, `AppModule`) | Starts Nest on the Fastify adapter and wires the modules | all modules |
| `health` | `GET /health` liveness answer with no database access; `GET /ready` (200 only while the database answers; for people and monitoring, not Render's health check); `GET /version` (the commit SHA baked into the image) | `infra/prisma` (for `/ready` only) |
| `events` | Events and their seats (read side): `GET /events`; `PrismaEventsRepository` | `common`, `infra/context`, `infra/prisma` |
| `bookings` | The HTTP side and the adapters of the booking rules: `POST /bookings`, `GET /bookings/:id`, `GET /events/:id/seats`; `PrismaBookingsRepository` (the `BookingStore`: hold transaction and row lock, conditional updates); `EventsSeatCatalog` (the `SeatCatalog`), `NestBookingLogger`; the `useFactory` that builds `BookingService` ([ADR 0013](adr/0013-booking-core-constructor-injection.md)) | `booking-core`, `events` (through `EventsService`), `common`, `infra/context`, `infra/clock`, `infra/prisma` |
| `booking-core` (`packages/booking-core`, a workspace package) | The booking rules: `BookingService` (seat map, hold, confirm, cancel, expiry), types, business errors, and the ports `BookingStore`, `SeatCatalog`, `Clock`, `UserContext`, `BookingLogger`. Plain TypeScript with no dependency; its `exports` expose only the index | none |
| `common` | The app's error codes (the business errors come from `booking-core`, plus `DbUnavailableError`) and the one global exception filter; the UUID pattern | `booking-core`, `infra/context` (the filter reads the process id) |
| `infra/context` | Request context in `AsyncLocalStorage` (`processId`, `userId`), the Fastify `onRequest` hook that sets it, `UserRequiredGuard` (401 without `X-User-Id`) | `common` |
| `infra/logging` | pino logger whose mixin adds `processId` and `userId` from the request context to every line; `AppLogger` makes Nest's own logs and `new Logger(...)` use it; hooks log each request and response | `infra/context` |
| `infra/clock` | `Clock`, so tests can move time | none |
| `fixtures` | Static events and seats: the seed data and the fixture of the in-memory test fakes; imports nothing | none |
| `infra/prisma` | `PrismaService` (Prisma client with the `pg` adapter, built by `createPgAdapter` so sessions run in UTC); the seed. Every query goes through a client extension that logs it with the `processId` and turns an unreachable, dropped or timed-out database into `DbUnavailableError` (503). `transaction()` retries on `40001` and `40P01`. At start-up it runs `SELECT now()`: with no database `app.listen()` fails and `main.ts` logs `startup failed` and exits with 1 | `common`, `generated/prisma`, PostgreSQL |
| `generated/prisma` | Prisma client generated from `prisma/schema.prisma` by `prisma generate`; gitignored | none |

Dependencies point one way: `bookings` → `events`, never back. Seat availability depends on bookings, so the seat-map read belongs to `bookings`.

## Interaction

```mermaid
flowchart LR
  client([HTTP client]) -->|"request + X-User-Id"| fastify[Fastify adapter]
  fastify -->|"onRequest hook"| ctx[RequestContext]
  fastify --> hc[HealthController]
  fastify --> vc[VersionController]

  subgraph health [health module]
    rc[ReadinessController] --> hs[HealthService] --> hr[HealthRepository]
  end
  fastify --> rc

  subgraph events [events module]
    ec[EventsController] --> es[EventsService] --> er[EventsRepository]
  end
  subgraph bookings [bookings module]
    bc[BookingsController] --> bs["BookingService (booking-core)"] --> br["BookingStore: BookingsRepository"]
  end

  fastify --> ec
  fastify --> bc
  bs -->|"event and seat lookup"| es
  er --> prisma[PrismaService]
  br --> prisma
  hr --> prisma
  prisma --> db[(PostgreSQL)]
```

The booking rules are `BookingService` of `booking-core`; it reaches storage, seats, time, the caller and logging only through its ports, which the `bookings` module binds to `BookingsRepository`, `EventsSeatCatalog`, `Clock`, `RequestContext` and `NestBookingLogger`. `EventsRepository` and `BookingsRepository` are abstract classes used as Nest tokens; the Prisma implementations are bound in the module files. Unit tests bind the in-memory fakes from `test/fakes/` instead. A hold runs as one transaction that locks the seat row (`SELECT ... FOR UPDATE`), expires the seat's old `HELD` rows and inserts; confirm, cancel and expire are single conditional `UPDATE ... RETURNING` statements. A unique violation on the partial index (`23505`, reported by Prisma as `P2010`) becomes `SeatTakenError`. Repositories reach the database only through `PrismaService.$queryRaw`, `$executeRaw` and `transaction()`, so none of them logs, retries or classifies errors by itself. Services read the user and the process id from `RequestContext` instead of taking them as parameters. Every log line written while a request is handled carries its `processId` (the pino mixin reads the same context). Any error thrown below a controller reaches the one global exception filter. `HealthController` and `VersionController` answer without calling anything below them; `ReadinessController` pings the database through `HealthService` and `HealthRepository` (`SELECT 1`).

## Principles

| Rule | Enforced by |
| --- | --- |
| Calls go downward only: controller → service → repository | dependency-cruiser: `controller-not-to-repository`, `service-not-to-controller`, `repository-not-upward` |
| Only repositories use Prisma (`infra/prisma` itself excepted); module files reach it only through `PrismaModule`, never the client, the Prisma packages or `PrismaService` | dependency-cruiser: `prisma-only-in-repositories`, `module-files-prisma-via-prisma-module` |
| A folder under `src/` uses another feature module only through its service or module file; every folder counts as a feature module except the shared ones (`common`, `infra`, `fixtures`, `generated`), which may not reach into a module either | dependency-cruiser: `module-boundary` |
| No circular imports (so `bookings` → `events` stays one-way) | dependency-cruiser: `no-circular` |
| `src/` never imports devDependencies | dependency-cruiser: `not-to-dev-dep` |
| `booking-core` imports only its own files (no `src/`, NestJS, Prisma, Node module or package) | dependency-cruiser: `library-imports-nothing-outside` |
| `src/` uses `booking-core` by its package name, never by a path into it | dependency-cruiser: `library-only-by-package-name` |
| Strict types, no unsafe `any`, no floating promises | `tsc --noEmit` (strict) and ESLint type-checked rules |
| `/health` and the build need no database | `npm run check` runs with no database; smoke test boots the app |
| The Prisma schema stays valid | `prisma validate` in `npm run check` |

All of these run in `npm run check` ([standards/checks.md](standards/checks.md)). Lab 2 proves that each dependency rule fires: `test/dependency-rules.spec.ts` runs the config on a throwaway project that has one violating file per rule, and fails if a rule has none (Lab 5 adds the two library rules the same way).

## Data model

Exactly three tables (Prisma models `Event`, `Seat`, `Booking`, mapped to snake_case tables and columns). `userId` is a plain string from the header: there is no users table. Every `datetime` below is a `timestamptz` column, and every application connection runs in UTC (`createPgAdapter` in `infra/prisma`: Prisma's pg adapter reads and writes times as UTC), so expiry does not depend on the database or process time zone.

```mermaid
erDiagram
  Event ||--o{ Seat : has
  Seat ||--o{ Booking : "is booked in"

  Event {
    uuid id PK
    string name
    datetime startsAt
  }
  Seat {
    uuid id PK
    uuid eventId FK
    string label "unique per event"
  }
  Booking {
    uuid id PK
    uuid seatId FK
    string userId "from X-User-Id"
    BookingStatus status
    datetime expiresAt
    datetime createdAt
    datetime updatedAt
  }
  DataMigration {
    string name PK "file in prisma/data-migrations/"
    datetime appliedAt
  }
```

`DataMigration` (`data_migrations`) stands apart: the start-up data step writes one row per applied file, and the app never reads it ([ADR 0010](adr/0010-migrations-at-container-start.md)).

Invariant: per seat, at most one booking that is `CONFIRMED` or `HELD` with `expiresAt` in the future. The database enforces the part that does not depend on time: the partial unique index `bookings_active_seat_key` on `bookings(seat_id)` where `status IN ('HELD', 'CONFIRMED')`. A hold past `expiresAt` stays `HELD` until something sets it to `EXPIRED`, so the hold transaction does that for the seat before it inserts.

```mermaid
stateDiagram-v2
  [*] --> HELD: hold
  HELD --> CONFIRMED: confirm before expiresAt
  HELD --> CANCELLED: cancel
  HELD --> EXPIRED: expiresAt passes
  CONFIRMED --> CANCELLED: cancel
```

## State updates per scenario

The user is always the `X-User-Id` value. A seat is **free** when it has no booking that is `CONFIRMED`, or `HELD` with `expiresAt` in the future.

| Scenario | Reads | Writes |
| --- | --- | --- |
| F0 health | nothing | nothing |
| F1 view event and seat map | `Event`, its `Seat` rows, their bookings to compute free or taken; three queries (event, seats, active bookings of all the seats in one `ANY(...)`) whatever the number of seats | nothing |
| F2 hold a seat | the seat and its current bookings | insert `Booking(HELD, userId, expiresAt = now + hold duration)`; must be atomic against the invariant (mechanism decided in the booking lab) |
| F3 confirm | the booking: owner, status, `expiresAt` | `HELD → CONFIRMED`, `updatedAt` set; refused if not the owner, not `HELD`, or already expired |
| F4 cancel | the booking: owner, status | `HELD` or `CONFIRMED → CANCELLED`, `updatedAt` set; the seat becomes free |
| F5 hold expires | `HELD` bookings with `expiresAt` in the past | the seat is free as soon as `expiresAt` passes (availability reads `expiresAt`); the row moves to `EXPIRED` later (mechanism decided in the booking lab) |

## Deployment

```mermaid
flowchart LR
  dev([Developer]) -->|PR| gh[GitHub]
  gh -->|pull_request| ci["CI: check, db-tests,<br/>docker, commitlint"]
  ci -->|"all green (ruleset)"| merge[Merge to main]
  merge -->|push| ci2[CI again]
  ci2 --> deploy[deploy job]
  deploy -->|"push :sha"| ghcr[(GHCR)]
  deploy -->|"deploy hook + imgURL"| render[Render]
  render -->|pull| ghcr
  render --> green["new container<br/>dist/start.js"]
  green -->|"migrate, listen, then /health = 200"| switch{{traffic switch}}
  blue["old container"] -.->|serves until the switch| users([Internet])
  switch --> users
  green --> neon[(Neon PostgreSQL)]
  deploy -->|"poll /version = sha"| users
```

The runner never holds the staging `DATABASE_URL` and uses no SSH: it pushes an image and calls one URL. Render keeps routing traffic to the old container until the new one passes its health check on `/health` ([ADR 0009](adr/0009-render-and-neon-for-staging.md)). That gates the switch because the new container listens only after its migrations and its start-up database check. `/ready` is not the health check: Render restarts instances that fail it, so a database outage would become a restart loop ([ADR 0011](adr/0011-render-health-check-on-health.md)).

Container start (`src/start.ts`, [ADR 0010](adr/0010-migrations-at-container-start.md)):

```mermaid
sequenceDiagram
  participant S as start.ts
  participant DB as PostgreSQL
  participant R as Render health check
  S->>DB: 1. prisma migrate deploy (lock_timeout 5s)
  S->>DB: 2. data migrations, each once, in a transaction
  S->>DB: 3. start-up check (SELECT now()), then the app listens
  R->>S: GET /health
  S-->>R: 200 (no database query), traffic moves here
  S->>DB: 4. CREATE INDEX CONCURRENTLY (background, failure only logged)
```

## Decisions

- [ADR 0001: NestJS with the Fastify adapter](adr/0001-nestjs-fastify.md)
- [ADR 0002: Prisma for data access](adr/0002-prisma.md)
- [ADR 0003: Passing the request context with AsyncLocalStorage](adr/0003-request-context-async-local-storage.md)
- [ADR 0004: Preventing double booking with a row lock and a partial unique index](adr/0004-preventing-double-booking.md)
- [ADR 0005: PostgreSQL as the database](adr/0005-postgresql.md)
- [ADR 0006: StrykerJS for mutation testing](adr/0006-stryker-for-mutation-testing.md)
- [ADR 0007: E2E tests on the built app as a separate process](adr/0007-e2e-on-the-built-app.md)
- [ADR 0008: GitHub Actions for CI, commitlint for commit messages](adr/0008-github-actions-and-commitlint.md)
- [ADR 0009: Render for staging, Neon for its database](adr/0009-render-and-neon-for-staging.md)
- [ADR 0010: Migrations at container start, in separate schema, data and index steps](adr/0010-migrations-at-container-start.md)
- [ADR 0011: Render's health check on /health, not /ready](adr/0011-render-health-check-on-health.md)
- [ADR 0012: The booking rules become the library booking-core, with the atomic hold behind BookingStore](adr/0012-booking-core-library-boundary.md)
- [ADR 0013: booking-core gets its ports by constructor injection, wired in one useFactory](adr/0013-booking-core-constructor-injection.md)
- [ADR 0014: k6 in Docker, local runs, and how the numbers are taken](adr/0014-k6-and-the-measurement-method.md)
