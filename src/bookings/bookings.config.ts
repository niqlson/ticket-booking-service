/** Injection token for the hold duration in milliseconds. */
export const HOLD_TTL_MS = Symbol('HOLD_TTL_MS');

const DEFAULT_HOLD_TTL_SECONDS = 300;

/** Reads HOLD_TTL_SECONDS (default 300); a value that is not a positive integer stops the start-up. */
export function holdTtlMsFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.HOLD_TTL_SECONDS;
  if (raw === undefined || raw === '') return DEFAULT_HOLD_TTL_SECONDS * 1000;
  const seconds = Number(raw);
  if (!Number.isInteger(seconds) || seconds <= 0) {
    throw new Error(`HOLD_TTL_SECONDS must be a positive integer, got "${raw}"`);
  }
  return seconds * 1000;
}
