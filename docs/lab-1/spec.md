# Lab 1 spec: foundation and application structure

## Goal
Users book event seats over an HTTP API: open an event, look at the seat map, hold a seat for a few minutes, then confirm or cancel. The core rule: two users never end up with the same seat. Lab 1 builds no booking logic. It lays the foundation (NestJS on Fastify with Prisma answering `GET /health`, the data schema, architecture docs, standards, ADRs, git hooks), and is done when `npm run check` passes.

## Scenarios
- **F1** View an event and its seat map (which seats are free).
- **F2** Hold a free seat: a `HELD` booking with `expiresAt` a few minutes ahead.
- **F3** Confirm own hold before it expires: `HELD → CONFIRMED`.
- **F4** Cancel own hold or booking: `→ CANCELLED`.
- **F5** An unconfirmed hold passes `expiresAt`: `HELD → EXPIRED`, the seat is free again.
- **F0 (Lab 1)** `GET /health` answers that the service is up.

F1–F5 are designed here (data model, state updates in `docs/ARCHITECTURE.md`) but implemented in later labs.

## Design
- **Stack:** TypeScript (strict), Node 24, npm, NestJS with the Fastify adapter, Prisma with PostgreSQL. Rationale: `docs/adr/0001-nestjs-fastify.md` (framework) and `docs/adr/0002-prisma.md` (data access).
- **Identity:** no login. The user is the string from the `X-User-Id` request header.
- **Modules:** `health` (`GET /health`), `infra/prisma` (`PrismaService`; does not connect at startup), `events` and `bookings` (empty Nest modules in Lab 1).
- **Layered architecture (not DDD):** controller → service → repository. Controllers handle HTTP and call only services; services hold the logic and call repositories; repositories are the only code that uses Prisma (module files reach it only through `PrismaModule`, never the client or its packages). Calls go only downward. A module uses another module only through its exported service. dependency-cruiser enforces these rules.
- **Data model (Prisma, exactly three tables):** `Event` (id, name, startsAt); `Seat` (id, eventId, label; label unique per event); `Booking` (id, seatId, userId string, status `HELD | CONFIRMED | CANCELLED | EXPIRED`, expiresAt, createdAt, updatedAt). One seat per booking; no users table.
- **Invariant (enforced in a later lab):** per seat, at most one booking that is `CONFIRMED` or `HELD` with `expiresAt` in the future.
- **Health:** `GET /health` returns `200 {"status":"ok"}` without touching the database.
- **Git hooks:** plain scripts in `.githooks/`; the npm `prepare` script sets `git config core.hooksPath .githooks` (no hook-manager dependency). pre-commit: format check, lint, typecheck of the staged content (the index), not the working tree. pre-push: tests, build.
- **Tooling:** ESLint (typescript-eslint), Prettier, Jest, dependency-cruiser. `npm run check` runs format check, lint, typecheck, dependency-cruiser, `prisma validate`, tests, build.
- **Docs:** `README.md` (idea, how to run), `docs/ARCHITECTURE.md`, `docs/standards/` (`spec-format.md`, `adr-format.md` (MADR), `definition-of-done.md`, `checks.md`, `coding-standards.md`), `docs/lab-1/audit.md`.

## Acceptance criteria
- [x] **AC1** `npm run check` exits 0 on a clean clone after `npm ci`, with no database running.
- [x] **AC2** The app starts on the Fastify adapter and `GET /health` returns `200` with body `{"status":"ok"}`; a Jest smoke test asserts this and runs in `npm run check`.
- [x] **AC3** `prisma/schema.prisma` defines exactly three models `Event`, `Seat`, `Booking` with the fields and status enum above; `npx prisma validate` passes.
- [x] **AC4** After `npm ci`, `git config core.hooksPath` prints `.githooks`; a commit containing a lint or format error is rejected by pre-commit; pre-push runs tests and build and blocks on failure.
- [x] **AC5** dependency-cruiser is configured with the layer and module rules from Design and runs as part of `npm run check`.
- [x] **AC6** `docs/ARCHITECTURE.md` has: overview, modules table, Mermaid interaction diagram, principles with how they are enforced, Mermaid ER diagram matching `schema.prisma`, state updates for F1–F5, links to ADRs.
- [x] **AC7** Two ADRs follow MADR and list only the options actually considered: `docs/adr/0001-nestjs-fastify.md` (Nest+Express, Nest+Fastify, plain Fastify) and `docs/adr/0002-prisma.md` (Prisma, TypeORM, Drizzle, raw SQL).
- [x] **AC8** `docs/standards/` contains the five files listed in Design.
- [x] **AC9** `docs/lab-1/audit.md` checks the code structure against this spec and names the top-3 unnecessary or wrong dependencies with evidence.
- [x] **AC10** `README.md` describes the idea and how to run the app and checks; `git ls-files` lists no `node_modules/`, `dist/` or `.env`.
- [x] **AC11** pre-commit judges the staged content only: a file staged with a lint or format error is rejected even if the working-tree copy was fixed afterwards; a clean staged file is accepted even if its working-tree copy has an unstaged error; the hook never modifies or stashes the working tree.

## Non-goals
- Event, seat and booking endpoints; hold/confirm/cancel/expiry logic; enforcing the no-double-booking invariant (later labs).
- Hold duration value (configurable, set in the booking lab).
- Proving that the dependency-cruiser boundary rules fail on a violation; Lab 1 modules are empty (Lab 2).
- Real authentication, CI pipeline, docker-compose, a running database and migrations (later labs).
