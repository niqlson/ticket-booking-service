import base from './jest.config.js';
import dbConfig from './jest.db.config.js';
import { typedTransform } from './jest.typed-transform.js';

/**
 * Coverage of the unit and integration levels together: one Jest run over two projects (the tests
 * that need no database, and `*.db.spec.ts` on PostgreSQL), so the report is merged. E2E tests run
 * the built app in another process and are not part of it. Needs `npm run db:up`.
 *
 * jest.db.config.js sets the process TZ to a non-UTC zone, and so it applies to both projects.
 */
const project = { rootDir: import.meta.dirname, transform: typedTransform };

export default {
  projects: [
    { ...base, ...project, displayName: 'no-database' },
    { ...dbConfig, ...project, displayName: 'database' },
  ],
  // testTimeout is a global option: Jest ignores it inside a project, so the 60 s of
  // jest.db.config.js would not apply here (database set-up timed out at the 5 s default).
  testTimeout: dbConfig.testTimeout,
  collectCoverageFrom: ['src/**/*.ts', '!src/generated/**', '!src/main.ts'],
  coverageReporters: [['text', { skipFull: true }], 'lcov'],
  // Branch coverage of the critical logic: the booking module and the two infra helpers that
  // retry transactions and map database errors.
  coverageThreshold: {
    './src/bookings/': { branches: 90 },
    './src/infra/prisma/retry.ts': { branches: 90 },
    './src/infra/prisma/db-errors.ts': { branches: 90 },
  },
};
