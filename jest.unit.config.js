import base from './jest.config.js';
import { typedTransform } from './jest.typed-transform.js';

/**
 * Unit level: `test/unit/` and the tests of booking-core, no database, no HTTP. The coverage threshold applies to the unit
 * module and counts these tests alone, so integration tests cannot cover for a missing unit test.
 */
export default {
  ...base,
  transform: typedTransform,
  roots: ['<rootDir>/test/unit', '<rootDir>/packages/booking-core/test'],
  collectCoverageFrom: ['packages/booking-core/src/booking-service.ts'],
  coverageThreshold: {
    './packages/booking-core/src/booking-service.ts': {
      statements: 100,
      branches: 100,
      functions: 100,
      lines: 100,
    },
  },
};
