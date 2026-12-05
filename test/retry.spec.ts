import { Logger } from '@nestjs/common';
import { isRetryable } from '../src/infra/prisma/db-errors.js';
import { TRANSACTION_RETRIES, PrismaService } from '../src/infra/prisma/prisma.service.js';
import { withRetry } from '../src/infra/prisma/retry.js';
import { pgError } from './helpers/db-error-fakes.js';

const noSleep = () => Promise.resolve();

// AC8: a fake that throws 40001 twice and then succeeds is retried.
describe('withRetry', () => {
  function flaky(failures: number, state = '40001') {
    let calls = 0;
    const fn = () => {
      calls++;
      return calls <= failures
        ? Promise.reject(pgError(state))
        : Promise.resolve(`done after ${calls}`);
    };
    return { fn, calls: () => calls };
  }

  it('runs again after 40001 twice and returns the third result', async () => {
    const op = flaky(2);

    await expect(
      withRetry(op.fn, { retries: 3, shouldRetry: isRetryable, sleep: noSleep }),
    ).resolves.toBe('done after 3');
    expect(op.calls()).toBe(3);
  });

  it('retries a deadlock (40P01) too', async () => {
    const op = flaky(1, '40P01');

    await expect(
      withRetry(op.fn, { retries: 3, shouldRetry: isRetryable, sleep: noSleep }),
    ).resolves.toBe('done after 2');
  });

  it('gives up after the first attempt and 3 retries, throwing the last error', async () => {
    const op = flaky(10);

    await expect(
      withRetry(op.fn, { retries: 3, shouldRetry: isRetryable, sleep: noSleep }),
    ).rejects.toMatchObject({ code: 'P2010' });
    expect(op.calls()).toBe(4);
  });

  it('does not retry an error that is not retryable', async () => {
    const op = flaky(10, '23505');

    await expect(
      withRetry(op.fn, { retries: 3, shouldRetry: isRetryable, sleep: noSleep }),
    ).rejects.toBeDefined();
    expect(op.calls()).toBe(1);
  });

  it('reports each retry and waits before it', async () => {
    const op = flaky(2);
    const attempts: number[] = [];
    const waits: number[] = [];

    await withRetry(op.fn, {
      retries: 3,
      shouldRetry: isRetryable,
      onRetry: (_error, attempt) => attempts.push(attempt),
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });

    expect(attempts).toEqual([1, 2]);
    expect(waits).toHaveLength(2);
    expect(waits.every((ms) => ms > 0)).toBe(true);
  });

  // The documented backoff: 20 ms, 40 ms, ... plus up to 20 ms of jitter.
  it('waits 20 ms, 40 ms and 60 ms plus up to 20 ms of jitter before the retries', async () => {
    const op = flaky(3);
    const waits: number[] = [];

    await withRetry(op.fn, {
      retries: 3,
      shouldRetry: isRetryable,
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });

    expect(waits).toHaveLength(3);
    waits.forEach((ms, i) => {
      expect(ms).toBeGreaterThanOrEqual(20 * (i + 1));
      expect(ms).toBeLessThan(20 * (i + 1) + 20);
    });
  });

  // Jitter keeps transactions that collided from retrying in step, so it must come from Math.random.
  it('adds jitter of up to 20 ms taken from Math.random', async () => {
    const waits: number[] = [];
    const original = Math.random;
    Math.random = () => 0.5;
    try {
      await withRetry(flaky(2).fn, {
        retries: 3,
        shouldRetry: isRetryable,
        sleep: (ms) => {
          waits.push(ms);
          return Promise.resolve();
        },
      });
    } finally {
      Math.random = original;
    }

    expect(waits).toEqual([30, 50]);
  });

  it('really waits when no sleep is given', async () => {
    const op = flaky(1);
    const started = performance.now();

    await withRetry(op.fn, { retries: 3, shouldRetry: isRetryable });

    expect(performance.now() - started).toBeGreaterThanOrEqual(15);
  });
});

// The same rule on the service that every repository uses.
describe('PrismaService.transaction', () => {
  function serviceWith(transaction: () => Promise<unknown>): PrismaService {
    const service = new PrismaService();
    Object.assign(service, { client: { $transaction: transaction } });
    return service;
  }

  const warnings: unknown[] = [];

  beforeEach(() => {
    warnings.length = 0;
    Logger.overrideLogger({
      log: () => undefined,
      error: () => undefined,
      warn: (message: unknown) => warnings.push(message),
    });
  });

  it('retries 40001 twice, then returns the result and logs each retry', async () => {
    let calls = 0;
    const service = serviceWith(() =>
      ++calls <= 2 ? Promise.reject(pgError('40001')) : Promise.resolve('ok'),
    );

    await expect(service.transaction(() => Promise.resolve('unused'))).resolves.toBe('ok');

    expect(calls).toBe(3);
    expect(warnings).toEqual([
      expect.objectContaining({ msg: 'db transaction retry', attempt: 1, code: '40001' }),
      expect.objectContaining({ msg: 'db transaction retry', attempt: 2, code: '40001' }),
    ]);
  });

  it(`gives up after ${TRANSACTION_RETRIES} retries`, async () => {
    let calls = 0;
    const service = serviceWith(() => {
      calls++;
      return Promise.reject(pgError('40P01'));
    });

    await expect(service.transaction(() => Promise.resolve())).rejects.toBeDefined();

    expect(calls).toBe(TRANSACTION_RETRIES + 1);
  });
});
