import { SeatTakenError } from '../src/common/errors/domain.errors.js';
import { AppModule } from '../src/app.module.js';
import { BookingsRepository } from '../src/bookings/bookings.repository.js';
import { FIXTURE_SEATS } from '../src/fixtures/events.fixture.js';
import { InMemoryEventsRepository } from './fakes/in-memory-events.repository.js';
import { EventsRepository } from '../src/events/events.repository.js';
import { withStubPrisma } from './fakes/stub-prisma.service.js';
import { createTestApp } from './helpers/create-app.js';

// AC13: a SeatTakenError from the repository (the index violation) is a 409, not a 500.
describe('POST /bookings when the repository reports SeatTakenError', () => {
  it('answers 409 SEAT_TAKEN', async () => {
    const app = await createTestApp({ imports: [AppModule] }, (builder) =>
      withStubPrisma(builder)
        .overrideProvider(EventsRepository)
        .useClass(InMemoryEventsRepository)
        .overrideProvider(BookingsRepository)
        .useValue({ hold: () => Promise.reject(new SeatTakenError()) }),
    );

    const res = await app.inject({
      method: 'POST',
      url: '/bookings',
      payload: { seatId: FIXTURE_SEATS[0].id },
      headers: { 'x-user-id': 'alice' },
    });
    await app.close();

    expect(res.statusCode).toBe(409);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('SEAT_TAKEN');
  });
});
