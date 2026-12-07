import type { EventsRepository } from '../../src/events/events.repository.js';
import { FIXTURE_EVENTS, FIXTURE_SEATS } from '../../src/fixtures/events.fixture.js';

const UNKNOWN = '00000000-0000-4000-8000-00000000dead';

/** What every EventsRepository must do, against the seeded fixture. */
export function describeEventsRepositoryContract(
  name: string,
  create: () => Promise<{ repository: EventsRepository }>,
): void {
  describe(`${name} satisfies the EventsRepository contract`, () => {
    let repo: EventsRepository;

    beforeEach(async () => {
      repo = (await create()).repository;
    });

    it('lists the events in start order', async () => {
      expect(await repo.list()).toEqual(FIXTURE_EVENTS.map((e) => ({ ...e })));
    });

    it('finds an event by id, or null', async () => {
      expect(await repo.findById(FIXTURE_EVENTS[1].id)).toEqual({ ...FIXTURE_EVENTS[1] });
      expect(await repo.findById(UNKNOWN)).toBeNull();
    });

    // The order of the seats is the seat map's job (booking-core), not the repository's.
    it('lists the seats of an event', async () => {
      const seats = await repo.listSeats(FIXTURE_EVENTS[0].id);

      const expected = FIXTURE_SEATS.filter((s) => s.eventId === FIXTURE_EVENTS[0].id);
      expect(seats).toHaveLength(expected.length);
      expect(seats).toEqual(expect.arrayContaining(expected.map((s) => ({ ...s }))));
      expect(await repo.listSeats(UNKNOWN)).toEqual([]);
    });

    it('finds a seat by id, or null', async () => {
      expect(await repo.findSeat(FIXTURE_SEATS[3].id)).toEqual({ ...FIXTURE_SEATS[3] });
      expect(await repo.findSeat(UNKNOWN)).toBeNull();
    });
  });
}
