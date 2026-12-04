import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { runWithRequestStore } from './request-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function firstString(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Starts the request context for every request: the business-process id is a valid incoming
 * X-Request-Id or a fresh UUID, and is sent back in the response header. Call it before the app
 * is initialised, so the hook is in place when Nest registers its routes.
 */
export function registerRequestContext(app: NestFastifyApplication): void {
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRequest', (request, reply, done) => {
      const incoming = firstString(request.headers['x-request-id']);
      const processId = incoming !== undefined && UUID.test(incoming) ? incoming : randomUUID();
      const user = firstString(request.headers['x-user-id'])?.trim();
      void reply.header('x-request-id', processId);
      runWithRequestStore({ processId, userId: user === '' ? undefined : user }, done);
    });
}
