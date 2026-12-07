import type { Seat } from '../../src/index.js';

// A small catalog for the rules' tests: two events with three rows of ten seats (A1..C10).

/** Deterministic v4-shaped UUIDs. */
function fixedUuid(kind: number, n: number): string {
  return `${kind.toString(16).padStart(8, '0')}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

export const EVENT_IDS: readonly string[] = [fixedUuid(1, 1), fixedUuid(1, 2)];

export const SEATS: readonly Seat[] = EVENT_IDS.flatMap((eventId, e) =>
  ['A', 'B', 'C'].flatMap((row, r) =>
    Array.from({ length: 10 }, (_, i) => ({
      id: fixedUuid(2, (e + 1) * 1000 + r * 10 + i + 1),
      eventId,
      label: `${row}${i + 1}`,
    })),
  ),
);
