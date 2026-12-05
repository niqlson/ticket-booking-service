import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { runWithRequestStore } from './request-context.js';

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Starts the request context for every request. The business-process id is always a fresh UUID,
 * never the client's X-Request-Id: two requests that send the same value must not share an id.
 * It is sent back in the X-Request-Id response header, so a client can quote it. Call this before
 * the app is initialised, so the hook is in place when Nest registers its routes.
 */
export function registerRequestContext(app: NestFastifyApplication): void {
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRequest', (request, reply, done) => {
      const processId = randomUUID();
      const user = firstString(request.headers['x-user-id'])?.trim();
      void reply.header('x-request-id', processId);
      runWithRequestStore({ processId, userId: user === '' ? undefined : user }, done);
    });
}
