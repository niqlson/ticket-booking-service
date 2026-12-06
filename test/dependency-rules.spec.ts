import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';

const run = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));
const configPath = join(root, '.dependency-cruiser.cjs');
const cli = join(root, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');

interface Violation {
  rule: string;
  from: string;
  to: string;
}

type Tree = Record<string, string>;

/** A file that only imports the given paths (relative to its own folder). */
const imports = (...paths: string[]): string =>
  [...paths.map((p) => `import '${p}';`), 'export {};'].join('\n');

// A project that follows every rule. Folder names are made up on purpose: the rules must not
// depend on a list of known module names.
const CLEAN: Tree = {
  'src/alpha/alpha.controller.ts': imports('./alpha.service.js'),
  'src/alpha/alpha.service.ts': imports(
    './alpha.repository.js',
    '../beta/beta.service.js',
    '../common/errors.js',
  ),
  'src/alpha/alpha.repository.ts': imports(
    '../infra/prisma/prisma.service.js',
    '../fixtures/data.js',
  ),
  'src/alpha/alpha.module.ts': imports(
    './alpha.controller.js',
    './alpha.service.js',
    '../beta/beta.module.js',
    '../infra/prisma/prisma.module.js',
    'booking-core',
  ),
  'src/beta/beta.service.ts': imports('./beta.repository.js'),
  'src/beta/beta.repository.ts': imports(),
  'src/beta/beta.module.ts': imports('./beta.service.js'),
  'src/common/errors.ts': imports(),
  'src/fixtures/data.ts': imports(),
  'src/generated/prisma/client.ts': imports(),
  'src/infra/prisma/prisma.service.ts': imports('../../generated/prisma/client.js'),
  'src/infra/prisma/prisma.module.ts': imports('./prisma.service.js'),
  // The library: it imports only its own files, and the app reaches it as `booking-core`.
  'packages/booking-core/src/index.ts': imports('./rules.js'),
  'packages/booking-core/src/rules.ts': imports(),
};

// Each added file breaks the rule named in the comment.
const VIOLATIONS: Tree = {
  // controller-not-to-repository
  'src/ctl/ctl.controller.ts': imports('./ctl.repository.js'),
  'src/ctl/ctl.repository.ts': imports(),
  // service-not-to-controller
  'src/svc/svc.service.ts': imports('./svc.controller.js'),
  'src/svc/svc.controller.ts': imports(),
  // repository-not-upward
  'src/rep/rep.repository.ts': imports('./rep.service.js'),
  'src/rep/rep.service.ts': imports(),
  // prisma-only-in-repositories: the generated client, and PrismaService, used in a service
  'src/dbsvc/dbsvc.service.ts': imports('../generated/prisma/client.js'),
  'src/dbsvc/other.service.ts': imports('../infra/prisma/prisma.service.js'),
  // module-files-prisma-via-prisma-module: a module file using PrismaService directly
  'src/dbmod/dbmod.module.ts': imports('../infra/prisma/prisma.service.js'),
  // module-boundary: one module (and a shared folder) using another module's repository
  'src/gamma/gamma.service.ts': imports('../beta/beta.repository.js'),
  'src/common/leak.ts': imports('../beta/beta.repository.js'),
  // no-circular
  'src/loop/a.ts': imports('./b.js'),
  'src/loop/b.ts': imports('./a.js'),
  // not-to-unresolvable
  'src/gone/gone.service.ts': imports('./missing.js'),
  // not-to-dev-dep: `devpkg` is a devDependency of the fixture project
  'src/dev/dev.service.ts': imports('devpkg'),
  // library-imports-nothing-outside: the app, a package and a Node module
  'packages/booking-core/src/to-app.ts': imports('../../../src/common/errors.js'),
  'packages/booking-core/src/to-package.ts': imports('devpkg'),
  'packages/booking-core/src/to-node.ts': imports('node:fs'),
  // library-only-by-package-name: a path into the library instead of its package name
  'src/deep/deep.service.ts': imports('../../packages/booking-core/src/rules.js'),
};

const EXPECTED: [rule: string, from: string][] = [
  ['controller-not-to-repository', 'src/ctl/ctl.controller.ts'],
  ['service-not-to-controller', 'src/svc/svc.service.ts'],
  ['repository-not-upward', 'src/rep/rep.repository.ts'],
  ['prisma-only-in-repositories', 'src/dbsvc/dbsvc.service.ts'],
  ['prisma-only-in-repositories', 'src/dbsvc/other.service.ts'],
  ['module-files-prisma-via-prisma-module', 'src/dbmod/dbmod.module.ts'],
  ['module-boundary', 'src/gamma/gamma.service.ts'],
  ['module-boundary', 'src/common/leak.ts'],
  ['no-circular', 'src/loop/a.ts'],
  ['not-to-unresolvable', 'src/gone/gone.service.ts'],
  ['not-to-dev-dep', 'src/dev/dev.service.ts'],
  ['library-imports-nothing-outside', 'packages/booking-core/src/to-app.ts'],
  ['library-imports-nothing-outside', 'packages/booking-core/src/to-package.ts'],
  ['library-imports-nothing-outside', 'packages/booking-core/src/to-node.ts'],
  ['library-only-by-package-name', 'src/deep/deep.service.ts'],
];

function writeTree(dir: string, tree: Tree): void {
  for (const [file, content] of Object.entries(tree)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), content);
  }
}

/** Runs the project's own dependency-cruiser config on a throwaway project, like `npm run depcruise`. */
async function cruise(tree: Tree): Promise<Violation[]> {
  const dir = mkdtempSync(join(tmpdir(), 'depcruise-'));
  try {
    writeTree(dir, tree);
    writeTree(dir, {
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          module: 'nodenext',
          moduleResolution: 'nodenext',
          target: 'ES2024',
          paths: { 'booking-core': ['./packages/booking-core/src/index.ts'] },
        },
      }),
      'package.json': JSON.stringify({
        name: 'fixture',
        version: '1.0.0',
        devDependencies: { devpkg: '1.0.0' },
      }),
      'node_modules/devpkg/package.json': JSON.stringify({
        name: 'devpkg',
        version: '1.0.0',
        main: 'index.js',
      }),
      'node_modules/devpkg/index.js': 'module.exports = 1;',
    });
    const args = [
      cli,
      'src',
      'packages/booking-core/src',
      '--config',
      configPath,
      '--output-type',
      'json',
    ];
    const stdout = await run(process.execPath, args, {
      cwd: dir,
      maxBuffer: 16 * 1024 * 1024,
    }).then(
      (result) => result.stdout,
      (error: { stdout?: string }) => error.stdout ?? '',
    );
    const report = JSON.parse(stdout) as {
      summary: { violations: { rule: { name: string }; from: string; to: string }[] };
    };
    return report.summary.violations.map((v) => ({ rule: v.rule.name, from: v.from, to: v.to }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// AC10: the dependency rules are proven to fire, not only configured.
describe('dependency-cruiser rules', () => {
  const TIMEOUT = 60_000;

  it(
    'reports nothing for a project that follows the rules',
    async () => {
      expect(await cruise(CLEAN)).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    'fires every rule on a file that breaks it',
    async () => {
      const violations = await cruise({ ...CLEAN, ...VIOLATIONS });
      const found = new Set(violations.map((v) => `${v.rule} ${v.from}`));

      for (const [rule, from] of EXPECTED) {
        expect(found).toContain(`${rule} ${from}`);
      }
    },
    TIMEOUT,
  );

  it(
    'names the specific offending import for the three layering examples',
    async () => {
      const violations = await cruise({ ...CLEAN, ...VIOLATIONS });

      expect(violations).toContainEqual({
        rule: 'controller-not-to-repository',
        from: 'src/ctl/ctl.controller.ts',
        to: 'src/ctl/ctl.repository.ts',
      });
      expect(violations).toContainEqual({
        rule: 'prisma-only-in-repositories',
        from: 'src/dbsvc/dbsvc.service.ts',
        to: 'src/generated/prisma/client.ts',
      });
      expect(violations).toContainEqual({
        rule: 'module-boundary',
        from: 'src/gamma/gamma.service.ts',
        to: 'src/beta/beta.repository.ts',
      });
      expect(violations).toContainEqual({
        rule: 'library-only-by-package-name',
        from: 'src/deep/deep.service.ts',
        to: 'packages/booking-core/src/rules.ts',
      });
    },
    TIMEOUT,
  );

  // Adding a rule to the config without a violating file here fails this test.
  it('has a violating file for every rule in the config', () => {
    const require = createRequire(import.meta.url);
    const config = require(configPath) as { forbidden: { name: string }[] };
    const covered = new Set(EXPECTED.map(([rule]) => rule));

    expect(config.forbidden.map((r) => r.name).filter((name) => !covered.has(name))).toEqual([]);
  });
});
