import { FIXTURE_EVENTS, FIXTURE_SEATS } from '../../fixtures/events.fixture.js';
import type { PrismaClient } from '../../generated/prisma/client.js';

/** Loads the static fixture into the database. Safe to run again: existing rows are skipped. */
export async function seedFixture(prisma: PrismaClient): Promise<void> {
  await prisma.event.createMany({
    data: FIXTURE_EVENTS.map((e) => ({ id: e.id, name: e.name, startsAt: e.startsAt })),
    skipDuplicates: true,
  });
  await prisma.seat.createMany({
    data: FIXTURE_SEATS.map((s) => ({ id: s.id, eventId: s.eventId, label: s.label })),
    skipDuplicates: true,
  });
}
