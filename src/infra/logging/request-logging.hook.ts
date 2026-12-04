import { Logger } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/**
 * One line when a request arrives and one when its response is sent. Both hooks run inside the
 * request context (registered after the context hook), so both carry the `processId`.
 */
export function registerRequestLogging(app: NestFastifyApplication): void {
  const logger = new Logger('HTTP');
  const fastify = app.getHttpAdapter().getInstance();

  fastify.addHook('onRequest', (request, _reply, done) => {
    logger.log({ msg: 'request received', method: request.method, url: request.url });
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
