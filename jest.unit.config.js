import base from './jest.config.js';

/**
 * Unit level: `test/unit/` only, no database, no HTTP. The coverage threshold applies to the unit
 * module and counts these tests alone, so integration tests cannot cover for a missing unit test.
 */
export default {
  ...base,
  // A type-aware compile (not per-file): with `isolatedModules`, TypeScript emits a `typeof X ===
  // 'undefined'` branch for every constructor parameter type, and those count as uncovered branches.
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        useESM: true,
        tsconfig: 'tsconfig.unit.json',
        // 151002: ts-jest's note that module "nodenext" is meant for isolatedModules. It still works here.
        diagnostics: { ignoreCodes: [151002] },
      },
    ],
  },
  roots: ['<rootDir>/test/unit'],
  collectCoverageFrom: ['src/bookings/bookings.service.ts'],
  coverageThreshold: {
    './src/bookings/bookings.service.ts': {
      statements: 100,
      branches: 100,
      functions: 100,
      lines: 100,
    },
  },
};
