# Checks

Everything runs from `package.json` scripts. There is no Makefile: the scripts already are the entry points.

```bash
npm run check
```

`check` runs the rows below in this order and stops at the first failure. It needs no database.

| Script | Tool | What it enforces |
| --- | --- | --- |
| `format:check` | Prettier | Code and config formatting (`npm run format` fixes it). Markdown, the lockfile and generated code are skipped |
| `lint` | ESLint, typescript-eslint type-checked rules | No unused variables, no floating promises, no unsafe `any` |
| `typecheck` | `tsc --noEmit`, strict | Types compile, including tests and config |
| `depcruise` | dependency-cruiser, `.dependency-cruiser.cjs` | Layer and module rules, no cycles, no devDependencies in `src/` (rules: [ARCHITECTURE.md](../ARCHITECTURE.md#principles)) |
| `prisma:validate` | Prisma | `prisma/schema.prisma` is valid |
| `test` | Jest | The smoke test, the prototype API tests, the logging tests, and `test/dependency-rules.spec.ts`: it runs the dependency-cruiser config on a throwaway project and requires every rule to fire on a file that breaks it |
| `build` | `tsc -p tsconfig.build.json` | The production build compiles |

## Database tests

Not part of `check`, which needs no database.

```bash
npm run db:up
npm run test:db
```

`db:up` starts the Postgres 17 from `docker-compose.yml` on host port `55432`. `test:db` runs `test/**/*.db.spec.ts` with `jest.db.config.js`. Each spec file creates its own throwaway database (`tb_test_<random>`), applies the committed migrations with `prisma migrate deploy`, seeds the fixture, and drops the database when it finishes. The throwaway database is set to `America/Los_Angeles` and the test process runs with `TZ=Pacific/Kiritimati`, so a dependence on either zone fails a test (AC14). The failure tests use a TCP proxy in front of PostgreSQL (`test/helpers/tcp-proxy.ts`) to lose the database in the middle of a request, and a real deadlock between two transactions to prove the retry. `test/startup-failure.spec.ts` (part of `npm test`, no database) builds `main.ts` with `tsc` into `node_modules/.cache/` and runs it against a closed port. `TEST_DATABASE_URL` points the tests at another server (default `postgresql://postgres:postgres@localhost:55432/postgres`). For the development database: `npm run db:migrate`, then `npm run db:seed` (both read `DATABASE_URL`).

## Git hooks

Plain scripts in `.githooks/`, enabled by the `prepare` script (`git config core.hooksPath .githooks`), so `npm ci` installs them. No hook manager, no extra dependency.

| Hook | Runs | Judges |
| --- | --- | --- |
| `pre-commit` | `format:check`, `lint`, `typecheck` | The **staged content**: the index is exported to a temporary directory and checked there, so unstaged edits on disk do not matter and the working tree is never touched |
| `pre-push` | `test`, `build` | The working tree |

A failing hook blocks the commit or push. Do not bypass it with `--no-verify`.

## Not checked

- The database tests (`npm run test:db`): they need PostgreSQL, so neither `check` nor the hooks run them.
- Markdown formatting and links.
- No CI pipeline in Lab 1, so nothing runs on the server side yet; the hooks and `npm run check` are local.
- Test coverage has no threshold.

## Adding a check

Add an npm script, add it to `check`, add a row above, and state in the lab spec which criterion it covers. A check that is not in `check` does not count.
