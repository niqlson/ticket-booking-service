import { InMemoryBookingsRepository } from '../src/bookings/in-memory-bookings.repository.js';
import { FIXTURE_SEATS } from '../src/fixtures/events.fixture.js';
import { describeBookingsRepositoryContract } from './helpers/bookings-repository.contract.js';

describeBookingsRepositoryContract('InMemoryBookingsRepository', () =>
  Promise.resolve({
    repository: new InMemoryBookingsRepository(),
    seatIds: FIXTURE_SEATS.slice(0, 4).map((s) => s.id),
  }),
);
