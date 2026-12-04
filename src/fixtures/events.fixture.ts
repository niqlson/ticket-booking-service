// Static data for the prototype and, later, the database seed. No imports: it stays usable from
// the seed script and from any module without creating a dependency edge.

/** Deterministic v4-shaped UUIDs, so tests and the seed agree on ids. */
function fixedUuid(kind: number, n: number): string {
  return `${kind.toString(16).padStart(8, '0')}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

export interface FixtureEvent {
  id: string;
  name: string;
  startsAt: Date;
}

export interface FixtureSeat {
  id: string;
  eventId: string;
  label: string;
}

export const FIXTURE_EVENTS: readonly FixtureEvent[] = [
  { id: fixedUuid(1, 1), name: 'Jazz Night', startsAt: new Date('2027-03-12T19:00:00Z') },
  { id: fixedUuid(1, 2), name: 'Symphony Evening', startsAt: new Date('2027-04-02T18:30:00Z') },
];

const ROWS = ['A', 'B', 'C'];
const SEATS_PER_ROW = 10;

/** Three rows of ten seats (A1..C10) for every event. */
export const FIXTURE_SEATS: readonly FixtureSeat[] = FIXTURE_EVENTS.flatMap((event, e) =>
  ROWS.flatMap((row, r) =>
    Array.from({ length: SEATS_PER_ROW }, (_, i) => ({
      id: fixedUuid(2, (e + 1) * 1000 + r * SEATS_PER_ROW + i + 1),
      eventId: event.id,
      label: `${row}${i + 1}`,
    })),
  ),
);
