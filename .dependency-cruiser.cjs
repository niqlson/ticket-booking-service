/**
 * Architecture rules from docs/lab-1/spec.md (Design):
 * layered architecture controller -> service -> repository, Prisma only in repositories,
 * and feature modules reach each other only through the other module's service or module file.
 */

const FEATURE_MODULES = '(events|bookings|health)';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular imports hide layering mistakes and break NestJS provider resolution.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment: 'Every import must resolve to a file or an installed package.',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'not-to-dev-dep',
      severity: 'error',
      comment: 'Application code must not import devDependencies: they are absent in production.',
      from: { path: '^src/' },
      to: { dependencyTypes: ['npm-dev'] },
    },
    {
      name: 'controller-not-to-repository',
      severity: 'error',
      comment: 'Layering: a controller calls services only, never repositories.',
      from: { path: '\\.controller\\.ts$' },
      to: { path: '\\.repository\\.ts$' },
    },
    {
      name: 'service-not-to-controller',
      severity: 'error',
      comment: 'Layering: calls go downward only; a service must not know controllers.',
      from: { path: '\\.service\\.ts$' },
      to: { path: '\\.controller\\.ts$' },
    },
    {
      name: 'repository-not-upward',
      severity: 'error',
      comment:
        'Layering: a repository must not call services or controllers. ' +
        'infra/ is excluded: PrismaService is infrastructure, not a service layer.',
      from: { path: '\\.repository\\.ts$' },
      to: { path: '\\.(service|controller)\\.ts$', pathNot: '^src/infra/' },
    },
    {
      name: 'prisma-only-in-repositories',
      severity: 'error',
      comment:
        'Only repositories (plus module files, narrowed by module-files-prisma-via-prisma-module, ' +
        'and infra/prisma itself) may use Prisma. Controllers and services get data through repositories.',
      from: { pathNot: ['\\.repository\\.ts$', '\\.module\\.ts$', '^src/infra/prisma/'] },
      to: {
        path: ['^src/generated/prisma', '^src/infra/prisma/', '^node_modules/(@prisma/|prisma/)'],
      },
    },
    {
      name: 'module-files-prisma-via-prisma-module',
      severity: 'error',
      comment:
        'A module file may reach Prisma only through PrismaModule: never the generated client, ' +
        'the Prisma packages or PrismaService.',
      from: { path: '\\.module\\.ts$', pathNot: '^src/infra/prisma/' },
      to: {
        path: ['^src/generated/prisma', '^src/infra/prisma/', '^node_modules/(@prisma/|prisma/)'],
        pathNot: '^src/infra/prisma/prisma\\.module\\.ts$',
      },
    },
    {
      name: 'module-boundary',
      severity: 'error',
      comment:
        'A feature module may use another feature module only through its service or module file.',
      from: { path: `^src/${FEATURE_MODULES}/` },
      to: {
        path: `^src/${FEATURE_MODULES}/`,
        pathNot: ['^src/$1/', '^src/[^/]+/[^/]+\\.(service|module)\\.ts$'],
      },
    },
  ],
  options: {
    doNotFollow: { path: ['node_modules', '^src/generated/'] },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
      extensions: ['.ts', '.js'],
    },
  },
};
