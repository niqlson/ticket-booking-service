import { pino, type DestinationStream, type Logger as Pino } from 'pino';
import { requestLogFields } from '../context/request-context.js';

/** Injection token for the root pino logger. */
export const PINO = Symbol('PINO');

/**
 * The root logger: JSON lines. The mixin runs on every line and adds `processId` and `userId` from
 * the request context, so no caller passes them. Lines written outside a request (start-up,
 * shutdown) simply have no `processId`.
 */
export function createPino(destination?: DestinationStream, level?: string): Pino {
  return pino(
    {
      level: level ?? process.env.LOG_LEVEL ?? 'info',
      base: null,
      timestamp: pino.stdTimeFunctions.isoTime,
      mixin: () => requestLogFields(),
    },
    destination,
  );
}
