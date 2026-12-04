import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { registerRequestContext } from './infra/context/request-context.hook.js';

/** Setup that main.ts and the tests share. Call it before `app.init()` or `app.listen()`. */
export function configureApp(app: NestFastifyApplication): void {
  registerRequestContext(app);
}
