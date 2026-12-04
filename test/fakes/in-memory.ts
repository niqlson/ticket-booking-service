import type { TestingModuleBuilder } from '@nestjs/testing';
import { BookingsRepository } from '../../src/bookings/bookings.repository.js';
import { EventsRepository } from '../../src/events/events.repository.js';
import { InMemoryBookingsRepository } from './in-memory-bookings.repository.js';
import { InMemoryEventsRepository } from './in-memory-events.repository.js';
import { withStubPrisma } from './stub-prisma.service.js';

/** Replaces the Prisma repositories with in-memory fakes and PrismaService with a stub: no database. */
export function withInMemoryRepositories(builder: TestingModuleBuilder): TestingModuleBuilder {
  return withStubPrisma(builder)
    .overrideProvider(EventsRepository)
    .useClass(InMemoryEventsRepository)
    .overrideProvider(BookingsRepository)
    .useClass(InMemoryBookingsRepository);
}
