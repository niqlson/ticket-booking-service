import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import { UserRequiredError } from '../../common/errors/domain.errors.js';

export interface RequestStore {
  /** The business-process id: one per request. */
  processId: string;
  /** The value of X-User-Id, if the request had one. */
  userId?: string;
}

const storage = new AsyncLocalStorage<RequestStore>();

/** Runs `fn` (and everything it starts, async work included) with `store` as the request context. */
export function runWithRequestStore<T>(store: RequestStore, fn: () => T): T {
  return storage.run(store, fn);
}

/** The fields the logger adds to every line written while a request is being handled. */
export function requestLogFields(): Partial<RequestStore> {
  const store = storage.getStore();
  return store === undefined ? {} : { processId: store.processId, userId: store.userId };
}

/**
 * Reads the request context set by the onRequest hook. Services use it instead of taking the
 * user or the process id as parameters (ADR on context passing).
 */
@Injectable()
export class RequestContext {
  get processId(): string | undefined {
    return storage.getStore()?.processId;
  }

  get userId(): string | undefined {
    return storage.getStore()?.userId;
  }

  requireUserId(): string {
    const userId = this.userId;
    if (userId === undefined) throw new UserRequiredError();
    return userId;
  }
}
