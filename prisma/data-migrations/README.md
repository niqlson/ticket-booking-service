# Data migrations

Applied by the container at start, after the schema migrations and before the app listens (`src/infra/migrations/data-migrations.ts`, [ADR 0010](../../docs/adr/0010-migrations-at-container-start.md)).

- One `.sql` file per change, named `NNNN_<what>.sql`; files run in name order, each once, recorded in `data_migrations`.
- Data only (`UPDATE`, `INSERT`, `DELETE`), never DDL: structure changes are Prisma migrations, indexes go in `../indexes/`.
- Each file runs in one transaction and must be quick. A large backfill is split into small batches across files, or done by the app later, not here: this step holds back the start.
- Seed data does not belong here: `npm run db:seed`.
