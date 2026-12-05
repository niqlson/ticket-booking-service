import base from './jest.config.js';

/**
 * E2E level: `test/e2e/*.e2e.spec.ts`. Each file starts the built app (`dist/main.js`) as its own
 * process over its own throwaway database, so it needs PostgreSQL (`npm run db:up`) and a build
 * (`npm run test:e2e` makes it).
 */
export default {
  ...base,
  testMatch: ['**/*.e2e.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  testTimeout: 60_000,
};
