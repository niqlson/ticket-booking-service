import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { registerRequestContext } from './infra/context/request-context.hook.js';
import { AppLogger } from './infra/logging/app-logger.js';
import { registerRequestLogging } from './infra/logging/request-logging.hook.js';

/**
 * Setup that main.ts and the tests share. Call it before `app.init()` or `app.listen()`. The
 * context hook must come first: the logging hooks rely on it for the process id.
 */
export function configureApp(app: NestFastifyApplication): void {
  app.useLogger(app.get(AppLogger, { strict: false }));
  registerRequestContext(app);
  registerRequestLogging(app);
}
