# ticket-booking-service

HTTP API for booking event seats. A user opens an event, looks at the seat map, picks a seat and holds it for a few minutes while deciding, then confirms the booking or cancels it. The hard part is the invariant behind it: two people never end up with the same seat.

There is no real login. A user is whatever ID comes in the `X-User-Id` header.

## Status: Lab 1 (foundation)

Only the foundation exists. The service answers `GET /health` and has the data schema, the module structure, the code-quality pipeline and the docs. Booking logic (events, holds, confirm, cancel, expiry) comes in later labs.

## Stack

TypeScript (strict) on Node 24, NestJS with the Fastify adapter, Prisma with PostgreSQL, Jest, ESLint, Prettier, dependency-cruiser. Why these: [ADR 0001](docs/adr/0001-nestjs-fastify.md) (NestJS on Fastify) and [ADR 0002](docs/adr/0002-prisma.md) (Prisma).

## Run

```bash
npm ci
npm run build
npm start
```

```bash
curl http://localhost:3000/health
```

The answer is `{"status":"ok"}`. `/health` does not touch the database, so Lab 1 needs no PostgreSQL. Configuration comes from environment variables (`PORT`, `DATABASE_URL`, see `.env.example`); Node does not load `.env` by itself.

## Checks

```bash
npm run check
```

Runs format check, lint, typecheck, dependency-cruiser rules, `prisma validate`, tests and build. It needs no database. `npm ci` also sets `core.hooksPath` to `.githooks`: pre-commit checks the staged content (format, lint, typecheck) and pre-push runs tests and the build. Details: [docs/standards/checks.md](docs/standards/checks.md).

## Docs

- [docs/lab-1/spec.md](docs/lab-1/spec.md): what Lab 1 builds and its acceptance criteria
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): modules, interaction, data model, state updates
- [docs/adr/](docs/adr): architecture decision records
- [docs/standards/](docs/standards): spec and ADR formats, Definition of Done, checks, coding standards
- [docs/lab-1/audit.md](docs/lab-1/audit.md): structure against spec, top-3 dependency findings
- [docs/lab-1/DEFENSE.md](docs/lab-1/DEFENSE.md): defense notes for Lab 1
- [ai/lab-1/](ai/lab-1): prompts and feedback log of the work done with AI
