# Lab 1 audit

Two questions: does the code structure match `spec.md`, and which dependencies are unnecessary or wrong. Findings are reported as found at commit `62fb1fd`. The author's decision on each is recorded under it.

## Method

| What | Command |
| --- | --- |
| Rule check and module graph | `npx depcruise src --config .dependency-cruiser.cjs` (also `--output-type text`) |
| Production dependency tree | `npm ls --omit=dev effect`, `npm ls --omit=dev --all --parseable \| wc -l` |
| Known vulnerabilities | `npm audit --omit=dev` |
| Declared vs imported packages | dependency-cruiser JSON output for `src`, `test` and the config files, compared with `package.json` |
| Schema vs spec | read `prisma/schema.prisma` against the spec's data model |

`knip` was not run: it is not installed and running it through `npx` was refused, so the declared-vs-imported comparison was done with dependency-cruiser instead.

## Structure against the spec

| Spec item | Result | Evidence |
| --- | --- | --- |
| Stack: NestJS on Fastify, Prisma, TypeScript strict (Design) | Matches | `src/main.ts` uses `FastifyAdapter`; `tsconfig.json` `strict: true` |
| Modules `health`, `infra/prisma`, `events`, `bookings` (Design) | Matches | the four folders exist; `events` and `bookings` are empty Nest modules, as planned |
| Layers controller → service → repository (Design) | Partly present | only `health` has a layer, a controller; no service or repository exists yet. Accepted: no logic yet, so nothing to put in them |
| Three tables with the listed fields and status enum (AC3) | Matches | `schema.prisma`: `Event`, `Seat` (`@@unique([eventId, label])`), `Booking` with `status`, `expiresAt`, `createdAt`, `updatedAt`; no users table |
| `/health` without a database (Design, AC2) | Matches | smoke test passes with `DATABASE_URL` unset |
| `X-User-Id` identity (Design) | Not implemented | no code reads the header yet; no scenario that needs it exists in Lab 1 |
| Module dependencies in `ARCHITECTURE.md` (`events` → `infra/prisma`, `bookings` → `events`) | Not in code | the modules are empty and import nothing; only `AppModule` imports the modules |
| Extra in code, not in spec | Noted | UUID ids and snake_case mapping, `enableShutdownHooks`, `PORT` env var, `prisma.config.ts`. UUIDs and snake_case are logged in `ai/lab-1/02-scaffold.md` |

The module graph from `depcruise` has these edges between modules: `app` → `health`, `events`, `bookings`, `infra/prisma`; `infra/prisma` → `generated/prisma`. There are no cycles and no rule violations.

## Top-3 dependency findings

### 1. `prisma` is a production dependency, and brings vulnerable `effect` with it

- **Evidence:** `npm ls --omit=dev effect` shows `@prisma/client → prisma → @prisma/config → effect@3.20.0`. `npm audit --omit=dev` reports 3 high-severity findings (ReDoS in `effect` ≤ 3.22.0), all on that chain. `node_modules/prisma` is 41 MB, `@prisma/client` 73 MB; the production tree has 224 packages besides the project.
- **Why it is there:** a deliberate decision of the author: `prisma migrate deploy` needs the CLI in production. `@prisma/client` pulls `prisma` in as well, so the CLI is in the production tree either way ([`1579e77`](../../ai/lab-1/02-scaffold.md)).
- **Cost:** a vulnerable package in the production image that the running service never uses.
- **Options:** (a) keep and accept until Prisma updates its pin; (b) add an npm `overrides` entry for `effect` to a patched version (3.22.6 exists; `@prisma/config` pins 3.20.0 exactly, so this needs a check that the CLI still works); (c) run migrations from a separate stage or image and keep the CLI out of the runtime image.
- **Decision (author):** the vulnerability risk is accepted. `effect` is used only by the Prisma CLI's config loader (`@prisma/config`), never by the running app, so the advisories do not reach the service's own code. Nothing changed.

### 2. `PrismaModule` is wired into `AppModule` but nothing uses it

- **Evidence:** `grep -rn "PrismaService\|prisma.module" src test` shows only `AppModule` importing `PrismaModule`; no class injects `PrismaService`. A health-only app still creates the Prisma client and the `pg` adapter on every boot.
- **Why it is there:** the spec names `infra/prisma` as a module, so this follows the spec; but the dependency is premature.
- **Cost:** startup work and an installed driver for no Lab 1 behavior; the dependency is declared at the app level, not by the modules that need it, which also differs from `ARCHITECTURE.md` (it lists `events` and `bookings` as depending on `infra/prisma`).
- **Option:** import `PrismaModule` from the feature modules when their repositories are added, and drop it from `AppModule`.
- **Decision (author):** keep it. The Lab 2 repositories will use `PrismaModule`, so removing it now would only mean adding it back.

### 3. The Prisma rule exempts every module file

- **Evidence:** `.dependency-cruiser.cjs:60` allows `\.module\.ts$` to import Prisma. Probe, with the file restored afterwards: adding `import { PrismaClient } from '../generated/prisma/client.js'` to `src/events/events.module.ts` gives `no dependency violations found`; the same import in `events.service.ts` is reported as `prisma-only-in-repositories`.
- **Why it is there:** the exception was added so `AppModule` could import `PrismaModule`. It is wider than that need, and it makes a wrong dependency edge (module file → generated client) invisible to a check that is supposed to guard it.
- **Cost:** the "Prisma only in repositories" principle in `ARCHITECTURE.md` is weaker than it reads.
- **Option:** allow module files to import only `src/infra/prisma/prisma.module.ts`, not `src/generated/prisma` or the `@prisma/*` packages.
- **Decision (author):** fix now. Spec first (`069f750`), then the new rule `module-files-prisma-via-prisma-module` (`ecb21cf`). All three bad imports (generated client, `@prisma/adapter-pg`, `PrismaService`) are now reported for a module file; importing `PrismaModule` is allowed. Verifying it exposed a second bug in the rules: `repository-not-upward` also flagged a repository importing `PrismaService` (its file name ends in `.service.ts`), which would have failed `npm run check` for the first real repository. Fixed in `0bfbced`.

## Looks unused, is not

| Package | Why it is needed |
| --- | --- |
| `@prisma/client` | no direct import, but the generated client `src/generated/prisma/client.ts` imports `@prisma/client/runtime/client` |
| `rxjs` | required peer dependency of `@nestjs/core` and `@nestjs/common` |
| `jest`, `ts-jest`, `typescript`, `prettier`, `dependency-cruiser`, `@types/*` | used by scripts and config, not by imports |

No declared package is unused.

## Also noticed

- `npm audit` (all dependencies) reports 21 findings (18 moderate, 3 high); the other 18 are in the dev tree (Jest and its dependencies) and do not reach production.
- Cruising more than `src` (for example `prisma.config.ts`) reports a `prisma-only-in-repositories` violation: the rule matches the `prisma` package, which a tooling config legitimately imports. `npm run depcruise` cruises `src` only, so `check` is unaffected.
