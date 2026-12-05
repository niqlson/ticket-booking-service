/**
 * A type-aware ts-jest compile (not per file) for the runs that measure coverage. With
 * `isolatedModules`, TypeScript emits a `typeof X === 'undefined'` branch for every constructor
 * parameter type, and those count as uncovered branches of the source file.
 */
export const typedTransform = {
  '^.+\\.ts$': [
    'ts-jest',
    {
      useESM: true,
      tsconfig: 'tsconfig.coverage.json',
      // 151002: ts-jest's note that module "nodenext" is meant for isolatedModules. It still works here.
      diagnostics: { ignoreCodes: [151002] },
    },
  ],
};
