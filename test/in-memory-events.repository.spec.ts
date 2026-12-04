import { InMemoryEventsRepository } from './fakes/in-memory-events.repository.js';
import { describeEventsRepositoryContract } from './helpers/events-repository.contract.js';

describeEventsRepositoryContract('InMemoryEventsRepository', () =>
  Promise.resolve({ repository: new InMemoryEventsRepository() }),
);
