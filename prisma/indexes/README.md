# Indexes

Built by the container after the app listens, in the background (`src/infra/migrations/indexes.ts`, [ADR 0010](../../docs/adr/0010-migrations-at-container-start.md)).

- One `.sql` file per index, named `NNNN_<what>.sql`, holding exactly one `CREATE [UNIQUE] INDEX CONCURRENTLY IF NOT EXISTS <name> ON ...;` statement. Anything else is rejected and logged.
- A failure is logged and the app keeps running; an invalid leftover of a failed build is dropped and built again on the next start.
- Prisma does not know these indexes: `prisma migrate dev` against a database that has them reports drift. Declare an index here only when building it inside a migration would block writes for too long.
