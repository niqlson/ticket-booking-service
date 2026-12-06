import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { DbUnavailableError } from '../../common/errors/domain.errors.js';
import { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { errorCode, isRetryable, isUnavailable } from './db-errors.js';
import { createPgAdapter } from './pg-adapter.js';
import { withRetry } from './retry.js';

/** Retries of a transaction that failed with 40001 or 40P01, after the first attempt. */
export const TRANSACTION_RETRIES = 3;

export type Transaction = Prisma.TransactionClient;

function rowCount(result: unknown): number | undefined {
  if (Array.isArray(result)) return result.length;
  return typeof result === 'number' ? result : undefined;
}

/**
 * The one Prisma client of the app. Every query goes through a client extension that logs it (the
 * operation, how long it took, how many rows or which error code; never the values) and turns
 * "database unavailable" errors into `DbUnavailableError`. Transactions retry on 40001 and 40P01.
 * On start-up it runs `SELECT now()`, so an unreachable database stops the app instead of waiting
 * for the first request.
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Database');
  private readonly client: PrismaClient;

  constructor() {
    this.client = new PrismaClient({
      adapter: createPgAdapter(process.env.DATABASE_URL),
    }).$extends(this.queryExtension()) as unknown as PrismaClient;
  }

  async onModuleInit(): Promise<void> {
    await this.client.$queryRaw`SELECT now()`;
    this.logger.log({ msg: 'database connection checked' });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }

  $queryRaw<T = unknown>(
    query: TemplateStringsArray | Prisma.Sql,
    ...values: unknown[]
  ): Prisma.PrismaPromise<T> {
    return this.client.$queryRaw<T>(query, ...values);
  }

  $executeRaw(
    query: TemplateStringsArray | Prisma.Sql,
    ...values: unknown[]
  ): Prisma.PrismaPromise<number> {
    return this.client.$executeRaw(query, ...values);
  }

  /** An interactive transaction, run again (up to `TRANSACTION_RETRIES` times) on 40001 or 40P01. */
  transaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.retrying(() => this.client.$transaction(fn));
  }

  /** Any unit of database work, run again like a transaction when it fails with 40001 or 40P01. */
  retrying<T>(fn: () => Promise<T>): Promise<T> {
    return withRetry(fn, {
      retries: TRANSACTION_RETRIES,
      shouldRetry: isRetryable,
      onRetry: (error, attempt) =>
        this.logger.warn({ msg: 'db transaction retry', attempt, code: errorCode(error) }),
    });
  }

  private queryExtension() {
    const logger = this.logger;
    return Prisma.defineExtension({
      name: 'db-log-and-availability',
      query: {
        async $allOperations({ model, operation, args, query }) {
          const started = performance.now();
          const line = { model, operation };
          try {
            const result: unknown = await query(args);
            logger.log({
              msg: 'db query',
              ...line,
              durationMs: Math.round(performance.now() - started),
              outcome: 'ok',
              rows: rowCount(result),
            });
            return result;
          } catch (error) {
            logger.warn({
              msg: 'db query',
              ...line,
              durationMs: Math.round(performance.now() - started),
              outcome: 'error',
              code: errorCode(error),
            });
            if (isUnavailable(error)) throw new DbUnavailableError({ cause: error });
            throw error;
          }
        },
      },
    });
  }
}
