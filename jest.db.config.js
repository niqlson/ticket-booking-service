import process from 'node:process';
import base from './jest.config.js';

// Not UTC, and not the database's zone (see test/helpers/test-database.ts): expiry must not depend on either.
process.env.TZ = 'Pacific/Kiritimati';

/** Tests that need the PostgreSQL from docker-compose. Each file makes its own throwaway database. */
export default {
  ...base,
  testMatch: ['**/*.db.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  testTimeout: 60_000,
};
