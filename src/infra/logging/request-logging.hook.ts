import { Logger } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

// The client's own X-Request-Id, for correlating with the caller's logs. It is only logged, never
// used as an id, and cut short so a client cannot fill the log with it.
const MAX_CLIENT_REQUEST_ID = 128;

function clientRequestId(header: string | string[] | undefined): string | undefined {
  const value = Array.isArray(header) ? header[0] : header;
  return value?.slice(0, MAX_CLIENT_REQUEST_ID);
}

/**
 * One line when a request arrives and one when its response is sent. Both hooks run inside the
 * request context (registered after the context hook), so both carry the `processId`.
 */
export function registerRequestLogging(app: NestFastifyApplication): void {
  const logger = new Logger('HTTP');
  const fastify = app.getHttpAdapter().getInstance();

  fastify.addHook('onRequest', (request, _reply, done) => {
    logger.log({
      msg: 'request received',
      method: request.method,
      url: request.url,
      clientRequestId: clientRequestId(request.headers['x-request-id']),
    });
    done();
  });

  fastify.addHook('onSend', (request, reply, payload, done) => {
    logger.log({
      msg: 'request completed',
      method: request.method,
      url: request.url,
      statusCode: reply.statusCode,
      durationMs: Math.round(reply.elapsedTime),
    });
    done(null, payload);
  });
}
