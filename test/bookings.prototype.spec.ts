import { AppModule } from '../src/app.module.js';
import { Clock } from '../src/infra/clock/clock.js';
import { withInMemoryRepositories } from './fakes/in-memory.js';
import { describeBookingsApi } from './helpers/bookings-api.scenarios.js';
import { createTestApp } from './helpers/create-app.js';
import { FakeClock } from './helpers/fake-clock.js';

// AC1: F1-F5 work through the HTTP API on in-memory repositories, with no database.
describeBookingsApi('bookings API (in-memory fakes, no database)', async () => {
  const clock = new FakeClock();
  const app = await createTestApp({ imports: [AppModule] }, (builder) =>
    withInMemoryRepositories(builder).overrideProvider(Clock).useValue(clock),
  );
  return { app, clock, close: () => app.close() };
});
