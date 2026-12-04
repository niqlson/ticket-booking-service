# ADR 0002: Prisma for data access

- Status: Accepted
- Date: 2026-12-04

## Context and problem statement

The repositories need a way to talk to PostgreSQL and a source for the three-table data model. The framework choice is a separate decision: [ADR 0001](0001-nestjs-fastify.md).

## Decision drivers

- Prisma is already in use by the author.
- Preference for Prisma's schema and generated types over TypeORM, Drizzle and raw SQL.

## Considered options

1. Prisma
2. TypeORM
3. Drizzle
4. Raw SQL

## Decision outcome

Chosen option: **Prisma (1)**, because it is already in use and its schema and generated types are preferred over TypeORM, Drizzle and raw SQL.

### Consequences

Good:

- One schema file (`prisma/schema.prisma`) is the source of the three-table model and the TypeScript types. `prisma validate` and `prisma generate` run without a database, so `npm run check` needs none.

Bad:

- Prisma needs a generate step (`postinstall`, generated code in `src/generated/`) and the Prisma CLI in production for migrations, so `prisma` is a production dependency. This pulls in transitive packages, among them `effect` with open high-severity advisories (see the [audit](../lab-1/audit.md)).
- Partial unique indexes, a candidate for the no-double-booking invariant, are available in Prisma 7.10.1 only as a preview feature (`previewFeatures = ["partialIndexes"]`). Checked with `prisma validate`: `@@unique(..., where: ...)` is rejected without the flag and accepted with it. A preview feature can change or be removed between versions.
- A partial index can cover only the part of the invariant that does not depend on time (for example at most one `CONFIRMED` booking per seat). A `HELD` booking whose `expiresAt` is still in the future cannot be an index predicate, because PostgreSQL requires index predicates to be immutable. That part needs a transaction or locking. How the invariant is enforced is decided in the booking lab.

Revisit if the `partialIndexes` preview feature is changed or removed.

## Pros and cons of the options

### 1. Prisma (chosen)

- Good: already used by the author; schema and generated types are preferred.
- Bad: generate step and generated code in the repository tree; CLI needed in production; partial indexes only as a preview feature.

### 2. TypeORM

- Good: not assessed in detail.
- Bad: rejected because the author prefers Prisma's schema and generated types and already uses Prisma.

### 3. Drizzle

- Good: not assessed in detail.
- Bad: rejected because the author already uses Prisma and prefers its schema and generated types.

### 4. Raw SQL

- Good: not assessed in detail.
- Bad: rejected because the author prefers Prisma's schema and generated types.
