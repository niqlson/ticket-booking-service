import {
  Catch,
  HttpException,
  Injectable,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { RequestContext } from '../../infra/context/request-context.js';
import { DomainError, type AppErrorCode } from './domain.errors.js';

const STATUS: Record<AppErrorCode, number> = {
  USER_REQUIRED: 401,
  NOT_OWNER: 403,
  NOT_FOUND: 404,
  SEAT_TAKEN: 409,
  INVALID_STATE: 409,
  HOLD_EXPIRED: 409,
  DB_UNAVAILABLE: 503,
};

interface ErrorBody {
  status: number;
  code: string;
  message: string;
}

const isDomainError = (exception: unknown): exception is DomainError<AppErrorCode> =>
  exception instanceof DomainError;

function describe(exception: unknown): ErrorBody {
  if (isDomainError(exception)) {
    return { status: STATUS[exception.code], code: exception.code, message: exception.message };
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const code = status === 400 ? 'BAD_REQUEST' : status === 404 ? 'NOT_FOUND' : 'HTTP_ERROR';
    return { status, code, message: exception.message };
  }
  return { status: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' };
}

/** The only place that turns an error into an HTTP response. */
@Catch()
@Injectable()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly context: RequestContext) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { status, code, message } = describe(exception);
    if (status >= 500) {
      this.logger.error(
        { msg: 'request failed', status, code },
        exception instanceof Error ? exception.stack : String(exception),
      );
    } else {
      this.logger.warn({ msg: 'request refused', status, code, reason: message });
    }
    host
      .switchToHttp()
      .getResponse<FastifyReply>()
      .status(status)
      .send({ error: { code, message }, processId: this.context.processId });
  }
}
