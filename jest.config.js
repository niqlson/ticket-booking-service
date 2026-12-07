/** @type {import('jest').Config} */
export default {
  testEnvironment: 'node',
  roots: ['<rootDir>/test', '<rootDir>/packages/booking-core/test'],
  testMatch: ['**/*.spec.ts'],
  // *.db.spec.ts and *.e2e.spec.ts need PostgreSQL: they run with `npm run test:db` and
  // `npm run test:e2e`, not in `npm run check`.
  testPathIgnorePatterns: ['/node_modules/', '\\.db\\.spec\\.ts$', '\\.e2e\\.spec\\.ts$'],
  extensionsToTreatAsEsm: ['.ts'],
  moduleNameMapper: {
    // The library's source, so tests need no build of it (the app resolves it as a package).
    '^booking-core$': '<rootDir>/packages/booking-core/src/index.ts',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.ts$': ['ts-jest', { useESM: true, tsconfig: 'tsconfig.json' }],
  },
};
