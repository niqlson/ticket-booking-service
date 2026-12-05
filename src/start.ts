import { bootstrap, describeFailure } from './bootstrap.js';
import { runDataMigrations } from './infra/migrations/data-migrations.js';
import { createIndexes } from './infra/migrations/indexes.js';
import { runSchemaMigrations } from './infra/migrations/schema-migrations.js';
import { createPino } from './infra/logging/logger.js';

// The container entry point, the same on staging and prod (docs/lab-4/spec.md, Design: Container
// start; docs/adr/0010). Schema and data migrations, and PrismaService's start-up database check,
// finish before the app listens, so Render's health check on /health cannot pass and no traffic
// arrives until they are done (docs/adr/0011): keep this order. Indexes are built after the
// app listens, outside the start-up path: a slow or failed index never fails the start. Seed data
// is never loaded here.
const log = createPino();

async function start(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL ?? '';
  await runSchemaMigrations({ databaseUrl }, log);
  await runDataMigrations(
    databaseUrl,
    process.env.DATA_MIGRATIONS_DIR ?? 'prisma/data-migrations',
    log,
  );
  await bootstrap();
  log.info({ msg: 'app listening' });
  createIndexes(databaseUrl, process.env.INDEXES_DIR ?? 'prisma/indexes', log).catch(
    (error: unknown) => log.error({ msg: 'index step failed', reason: describeFailure(error) }),
  );
}

start().catch((error: unknown) => {
  log.fatal({ msg: 'startup failed', reason: describeFailure(error) });
  process.exit(1);
});
