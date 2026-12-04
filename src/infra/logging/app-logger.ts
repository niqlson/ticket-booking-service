import { Inject, Injectable, type LoggerService } from '@nestjs/common';
import type { Logger as Pino } from 'pino';
import { PINO } from './logger.js';

type Level = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

/**
 * Nest's LoggerService on top of pino, so Nest's own logs, `new Logger(Context)` in our classes
 * and the HTTP logging all end up as the same JSON lines. A log call can pass an object:
 * `logger.log({ msg: 'seat held', seatId })` writes `seatId` as a field.
 */
@Injectable()
export class AppLogger implements LoggerService {
  constructor(@Inject(PINO) private readonly pino: Pino) {}

  log(message: unknown, ...params: unknown[]): void {
    this.write('info', message, params);
  }

  warn(message: unknown, ...params: unknown[]): void {
    this.write('warn', message, params);
  }

  error(message: unknown, ...params: unknown[]): void {
    this.write('error', message, params);
  }

  debug(message: unknown, ...params: unknown[]): void {
    this.write('debug', message, params);
  }

  verbose(message: unknown, ...params: unknown[]): void {
    this.write('debug', message, params);
  }

  fatal(message: unknown, ...params: unknown[]): void {
    this.write('fatal', message, params);
  }

  // Nest calls `error(message, stack?, context?)` and the others `(message, context?)`: the last
  // string argument is the context, and for errors an earlier string is the stack.
  private write(level: Level, message: unknown, params: unknown[]): void {
    const rest = [...params];
    const context = typeof rest.at(-1) === 'string' ? (rest.pop() as string) : undefined;
    const stack = level === 'error' && typeof rest[0] === 'string' ? rest[0] : undefined;

    let fields: Record<string, unknown> = {};
    let text: string;
    if (message instanceof Error) {
      text = message.message;
      fields = { stack: message.stack };
    } else if (typeof message === 'object' && message !== null) {
      const { msg, ...others } = message as Record<string, unknown>;
      text = typeof msg === 'string' ? msg : '';
      fields = others;
    } else {
      text = String(message);
    }
    this.pino[level]({ ...fields, ...(context && { context }), ...(stack && { stack }) }, text);
  }
}
