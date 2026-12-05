import { holdTtlMsFromEnv } from '../../src/bookings/bookings.config.js';

// Lab 2 Design (Hold): HOLD_TTL_SECONDS, default 300. A value that is not a positive integer
// stops the start-up instead of silently giving a hold of the wrong length (Lab 3, AC7: this
// branch was the least covered one in src/bookings/).
describe('holdTtlMsFromEnv', () => {
  it('defaults to 300 seconds when HOLD_TTL_SECONDS is not set', () => {
    expect(holdTtlMsFromEnv({})).toBe(300_000);
  });

  it('defaults to 300 seconds when HOLD_TTL_SECONDS is empty', () => {
    expect(holdTtlMsFromEnv({ HOLD_TTL_SECONDS: '' })).toBe(300_000);
  });

  it.each([
    ['1', 1_000],
    ['45', 45_000],
    ['3600', 3_600_000],
  ])('turns HOLD_TTL_SECONDS=%s into %i milliseconds', (raw, expected) => {
    expect(holdTtlMsFromEnv({ HOLD_TTL_SECONDS: raw })).toBe(expected);
  });

  it.each(['0', '-5', '1.5', 'abc', '10s', ' ', 'NaN', 'Infinity'])(
    'rejects HOLD_TTL_SECONDS=%j and names the value in the message',
    (raw) => {
      expect(() => holdTtlMsFromEnv({ HOLD_TTL_SECONDS: raw })).toThrow(
        `HOLD_TTL_SECONDS must be a positive integer, got "${raw}"`,
      );
    },
  );

  it('reads process.env when no environment is given', () => {
    const before = process.env.HOLD_TTL_SECONDS;
    process.env.HOLD_TTL_SECONDS = '7';
    try {
      expect(holdTtlMsFromEnv()).toBe(7_000);
    } finally {
      if (before === undefined) delete process.env.HOLD_TTL_SECONDS;
      else process.env.HOLD_TTL_SECONDS = before;
    }
  });
});
