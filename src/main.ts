import { Logger } from '@nestjs/common';
import { bootstrap, describeFailure } from './bootstrap.js';

// The app alone, on a database that is already migrated (development, tests). The container
// starts `start.ts` instead, which migrates first.

// A start-up failure (such as no database) is logged as one JSON line and the process exits with 1.
bootstrap().catch((error: unknown) => {
  new Logger('Bootstrap').fatal(
    { msg: 'startup failed', reason: describeFailure(error) },
    error instanceof Error ? error.stack : undefined,
  );
  process.exit(1);
});
