import base from './jest.config.js';

/** Tests that need the PostgreSQL from docker-compose. Each file makes its own throwaway database. */
export default {
  ...base,
  testMatch: ['**/*.db.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  testTimeout: 60_000,
};
