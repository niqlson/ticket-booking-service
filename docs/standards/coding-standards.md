# Coding standards

Rules marked **(enforced)** fail `npm run check`; the others are reviewed by hand.

## Language and modules

- TypeScript with `strict`. No `any`; unsafe use is a lint error **(enforced)**.
- The project is ESM (`"type": "module"`). Relative imports end in `.js`, for example `import { X } from './x.js'`.
- Do not use `import type` for a class that NestJS injects: decorator metadata needs the real import.
- Configuration comes from environment variables (`.env.example` lists them). No secrets in the repository.

## Layers

Each feature module uses three layers, named by file suffix:

- `*.controller.ts`: HTTP only. Reads the request, calls one service, shapes the response. No business logic, no database access.
- `*.service.ts`: business rules. Calls repositories and other modules' services.
- `*.repository.ts`: the only place that uses Prisma. Returns data, no business rules. It talks to the database through `PrismaService.$queryRaw`, `$executeRaw` and `transaction()` only; they log, retry and map failures, so a repository has no retry or availability handling of its own. Raw SQL uses `$queryRaw`/`$executeRaw` tagged templates only, never string concatenation. In-memory repositories are test fakes in `test/fakes/`, checked against the same contract suite as the Prisma ones (`test/helpers/*-repository.contract.ts`).

Calls go downward only **(enforced)**. A controller never calls a repository; Prisma is used in repositories only **(enforced)**. A module file lists `PrismaModule` in its imports and nothing else from Prisma: not the generated client, not the `@prisma/*` packages, not `PrismaService` **(enforced)**. A repository gets `PrismaService` injected. Another feature module is used only through its service or module file **(enforced)**. No circular imports **(enforced)**. A module with no logic (`health`) may stop at the controller.

Every folder directly under `src/` is a feature module, and `module-boundary` covers it with no config change. A folder that all modules share (today `common`, `infra`, `fixtures`, `generated`) must be listed in `SHARED_FOLDERS` in `.dependency-cruiser.cjs`; otherwise importing from it is reported as a violation.

## HTTP and data

- The user is the string in the `X-User-Id` header. There is no authentication and no users table.
- Time columns are `timestamptz` (`@db.Timestamptz(3)`), never `timestamp`. Every Prisma client is built with `createPgAdapter` (UTC sessions), never with `new PrismaPg(...)` directly: the adapter assumes UTC, so a session in another zone shifts every time by its offset.
- Ids are UUIDs. Tables and columns are snake_case in the database (`@@map`, `@map`) and camelCase in code.
- `GET /health` never touches the database.
- A change to `prisma/schema.prisma` updates the data model in `docs/ARCHITECTURE.md` in the same commit.

## Tests

- Tests live in `test/` and are named `*.spec.ts`.
- A test is derived from an acceptance criterion and names it in a comment (`// AC2: ...`).
- A new test is run once against broken code, so it is seen to fail.

## Commits

- Conventional Commits. Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`, `perf`. Scopes: `events`, `bookings`, `infra`, `ai`, `deps`, `hooks`, `adr`, `lab-<N>`; no scope for root-level changes. commitlint (`commitlint.config.js`) enforces the format, types and scopes **(enforced: `commit-msg` hook and the `commitlint` CI job)**.
- Every commit ends with the AI co-author trailer when the AI worked on it.
- One logical step per commit, and every commit passes `npm run check`.
- Never amend or rewrite history; fix with a new commit or `git revert`.
- Everything in the repository is in English.
