/**
 * Architecture rules from docs/lab-1/spec.md (Design):
 * layered architecture controller -> service -> repository, Prisma only in repositories,
 * and feature modules reach each other only through the other module's service or module file.
 * Lab 5 adds two rules for packages/booking-core (docs/adr/0012): the library imports nothing
 * outside itself, and the app reaches it only by its package name.
 */

// Every folder directly under src/ is a feature module unless it is listed here. A new folder is
// therefore covered by module-boundary without touching this file. These four are shared by all
// modules: other folders may import anything from them.
const SHARED_FOLDERS = '(common|infra|fixtures|generated)';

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
        'A folder under src/ may use another feature module only through its service or module ' +
        'file. Every folder counts as a feature module except the shared ones (SHARED_FOLDERS), ' +
        'and the shared ones may not reach into a feature module either.',
      from: { path: '^src/([^/]+)/' },
      to: {
        path: `^src/(?!${SHARED_FOLDERS}/)[^/]+/`,
        pathNot: ['^src/$1/', '^src/[^/]+/[^/]+\\.(service|module)\\.ts$'],
      },
    },
    {
      name: 'library-imports-nothing-outside',
      severity: 'error',
      comment:
        'packages/booking-core is the rules of the system and knows no implementation: it may ' +
        'import only its own files. No src/, NestJS, Prisma, Node module or other package.',
      from: { path: '^packages/booking-core/src/' },
      to: { pathNot: '^packages/booking-core/src/' },
    },
    {
      name: 'library-only-by-package-name',
      severity: 'error',
      comment:
        'The app uses the library through its public contract: `import ... from "booking-core"`. ' +
        'A relative path into packages/booking-core (or its src/ files) bypasses the package ' +
        'exports and is forbidden.',
      from: { path: '^src/' },
      to: { path: '^packages/booking-core/', dependencyTypesNot: ['aliased'] },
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
