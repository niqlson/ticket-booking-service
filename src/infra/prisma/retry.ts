export interface RetryOptions {
  /** Retries after the first attempt. */
  retries: number;
  shouldRetry: (error: unknown) => boolean;
  /** Called before each retry; `attempt` is the number of the attempt that just failed. */
  onRetry?: (error: unknown, attempt: number) => void;
  /** Waits before a retry; a test passes a no-op. */
  sleep?: (ms: number) => Promise<void>;
}

const BACKOFF_MS = 20;

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `fn` again when it fails with a retryable error, up to `retries` times, with a short
 * backoff (20 ms, 40 ms, ... plus jitter, so colliding transactions do not retry in step). Any
 * other error, and the last failure, is thrown as it is.
 */
export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  const sleep = options.sleep ?? wait;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt > options.retries || !options.shouldRetry(error)) throw error;
      options.onRetry?.(error, attempt);
      await sleep(BACKOFF_MS * attempt + Math.random() * BACKOFF_MS);
    }
  }
}
