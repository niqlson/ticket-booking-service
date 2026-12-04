# ADR 0001: NestJS on Fastify with Prisma

- Status: Accepted
- Date: 2026-12-04

## Context and problem statement

The service needs an HTTP framework and a database access layer. Two decisions are made together because they set the shape of every later lab: which framework (and HTTP server under it) hosts the controller → service → repository layers, and how the repositories talk to PostgreSQL.

## Decision drivers

- The course does not accept Express without a justification.
- Fastify is reported by benchmarks as faster and more efficient than Express inside NestJS, with lower latency. Not measured in this project.
- Vast prior experience with NestJS.
- No experience with Fastify. This is a known downside, accepted.
- Already uses Prisma and prefers its schema and generated types over the alternatives.

## Considered options

Framework and HTTP server:

1. NestJS with the Express adapter
2. NestJS with the Fastify adapter
3. Plain Fastify without NestJS

Data access:

4. Prisma
5. TypeORM
6. Drizzle
7. Raw SQL

## Decision outcome

Chosen options: **NestJS with the Fastify adapter (2)** and **Prisma (4)**.

- NestJS because of prior experience and because its module system and dependency injection match the planned module and layer structure.
- Fastify instead of Express because the course asks for a justification of Express and the only one available is "it is the default", while Fastify is reported as faster with lower latency. Performance is the stated reason, and it is taken from published benchmarks, not from a measurement of this service.
- Prisma because it is already in use and its schema and generated types are preferred over TypeORM, Drizzle and raw SQL.

### Consequences

Good:

- NestJS controllers, services and DI are the same on both adapters, so the Fastify choice costs little to reverse.
- One schema file (`prisma/schema.prisma`) is the source of the three-table model and the TypeScript types. `prisma validate` and `prisma generate` run without a database, so `npm run check` needs none.

Bad:

- No Fastify experience: friction is likely (request and reply objects differ from Express, Express-only middleware needs Fastify equivalents, tests use `app.inject`).
- The performance reason is unverified for this workload. A seat-booking API may be limited by the database, not the HTTP server.
- Prisma needs a generate step (`postinstall`, generated code in `src/generated/`) and the Prisma CLI in production for migrations, so `prisma` is a production dependency. This pulls in transitive packages, among them `effect` with open high-severity advisories (see [audit](../lab-1/audit.md)).
- Partial unique indexes, a candidate for the no-double-booking invariant, are available in Prisma 7.10.1 only as a preview feature (`previewFeatures = ["partialIndexes"]`). Checked with `prisma validate`: `@@unique(..., where: ...)` is rejected without the flag and accepted with it. A preview feature can change or be removed between versions.
- A partial index can cover only the part of the invariant that does not depend on time (for example at most one `CONFIRMED` booking per seat). A `HELD` booking whose `expiresAt` is still in the future cannot be an index predicate, because PostgreSQL requires index predicates to be immutable. That part needs a transaction or locking. How the invariant is enforced is decided in the booking lab.

Revisit if the Fastify adapter keeps causing friction or a measurement shows no latency gain, if the `partialIndexes` preview feature is changed or removed, or if the invariant ends up mostly in raw SQL.

## Pros and cons of the options

### 1. NestJS with Express

- Good: the NestJS default; the most documentation and middleware assume it; no new thing to learn.
- Bad: slower than Fastify in the reported benchmarks; the course requires a justification and the only one is that it is the default.

### 2. NestJS with Fastify (chosen)

- Good: same NestJS code as option 1; reported lower latency and overhead; satisfies the course rule.
- Bad: new to the author; some Express-oriented examples and middleware do not apply directly.

### 3. Plain Fastify

- Good: the fewest layers; the smallest overhead.
- Bad: no module system or DI, so the layered module boundaries would have to be built by hand; combines two unknowns (Fastify and a custom structure) for no benefit the project needs.

### 4. Prisma (chosen)

- Good: already used; schema and generated types preferred; validates and generates without a database.
- Bad: generate step and generated code in the repository tree; CLI needed in production; partial indexes only as a preview feature.

### 5. TypeORM

- Good: decorator-based entities fit NestJS; mature; Nest has an integration package.
- Bad: rejected because the author prefers Prisma's schema and generated types and already uses Prisma; no Lab 1 need it would meet better.

### 6. Drizzle

- Good: SQL-like queries, schema in TypeScript, no generate step.
- Bad: rejected because the author already uses Prisma and prefers its schema and generated types; it would be a new tool to learn with no Lab 1 need it would meet better.

### 7. Raw SQL

- Good: full control over constraints and locking, which the double-booking invariant needs; no mapping layer.
- Bad: rejected because there are no generated types and mapping and migrations are by hand, against the stated preference for generated types. May still be used for the invariant (see consequences).
