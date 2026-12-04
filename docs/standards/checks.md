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
| `test` | Jest | The smoke test boots the app on Fastify and calls `GET /health` |
| `build` | `tsc -p tsconfig.build.json` | The production build compiles |

## Git hooks

Plain scripts in `.githooks/`, enabled by the `prepare` script (`git config core.hooksPath .githooks`), so `npm ci` installs them. No hook manager, no extra dependency.

| Hook | Runs | Judges |
| --- | --- | --- |
| `pre-commit` | `format:check`, `lint`, `typecheck` | The **staged content**: the index is exported to a temporary directory and checked there, so unstaged edits on disk do not matter and the working tree is never touched |
| `pre-push` | `test`, `build` | The working tree |

A failing hook blocks the commit or push. Do not bypass it with `--no-verify`.

## Not checked

- Markdown formatting and links.
- No CI pipeline in Lab 1, so nothing runs on the server side yet; the hooks and `npm run check` are local.
- Test coverage has no threshold.
- That each dependency rule fails on a violation: the rules are configured and run in Lab 1, the proof is a Lab 2 task.

## Adding a check

Add an npm script, add it to `check`, add a row above, and state in the lab spec which criterion it covers. A check that is not in `check` does not count.
