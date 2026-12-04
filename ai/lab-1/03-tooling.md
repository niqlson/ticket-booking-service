# 03 — Tooling and hooks

## Step goal
Add the code-quality pipeline from `docs/lab-1/spec.md`. Covers **AC1** (`npm run check` on a clean clone, no database), **AC4** (git hooks via `core.hooksPath`; pre-commit and pre-push block bad changes) and **AC5** (dependency-cruiser rules configured and run in `npm run check`).

## My input (verbatim)
> Reread claude.md first, commit size rule is updated. [...] Yeah, start tooling setup.

The middle part of the message (prisma into dependencies, effect audit note) is logged in `02-scaffold.md`. The updated rule in `CLAUDE.md` (line 19): one commit per logical step that works on its own, and every commit passes `npm run check`. The step was split into one commit per tool for that reason.

## AI questions and my answers
None asked. Decisions the AI made, listed for review:
- **Prettier:** single quotes, trailing commas, width 100. Markdown, the lockfile and the generated client are not formatted.
- **ESLint:** flat config, `typescript-eslint` `recommendedTypeChecked`. No `eslint-config-prettier` and no `globals` package: typescript-eslint v8 has no formatting rules, and `no-undef` is off for TypeScript, so both would be unneeded dependencies (the lab 1 audit is about those).
- **Hooks:** ~~the scripts run the checks on the whole working tree, not only on staged files, so a commit is judged on what is on disk~~ (changed after review, see feedback 1). `prepare` is `git config core.hooksPath .githooks || echo ...`, which does not fail in an environment without git.
- **dependency-cruiser rules** (`.dependency-cruiser.cjs`): `no-circular`, `not-to-unresolvable`, `not-to-dev-dep`, `controller-not-to-repository`, `service-not-to-controller`, `repository-not-upward`, `prisma-only-in-repositories` (allowed from `*.repository.ts`, `*.module.ts` and `src/infra/prisma/`), `module-boundary` (a feature module may import another only through `*.service.ts` or `*.module.ts`).
- **Known limitation:** the feature module names are listed in one constant (`FEATURE_MODULES`), so a new module must be added there or `module-boundary` will not cover it.

## AI result
Commits, each passing `npm run check`:
- `31e7c4b` `chore: add Prettier with format and format:check scripts`
- `ef05022` `chore: add ESLint with typescript-eslint type-checked rules`
- `3eab8c9` `chore: add dependency-cruiser with layer and module rules`
- `eec956d` `chore(hooks): add pre-commit and pre-push hooks via core.hooksPath`

`npm run check` is now: `format:check → lint → typecheck → depcruise → prisma:validate → test → build`.

Verification (output seen, not assumed):
- **AC1:** fresh `git clone` of the branch, `npm ci`, `env -u DATABASE_URL npm run check` exits 0.
- **AC4:** after `npm ci` in the fresh clone `git config core.hooksPath` prints `.githooks`. A staged file with a formatting error and one with an unused variable were each rejected by pre-commit (exit 1, nothing committed). `.githooks/pre-push` exits 1 with a deliberately broken `/health` response (1 test failed) and 0 on the restored code. The throwaway files were deleted and not committed.
- **AC5:** `npm run depcruise` reports no violations on the real code. As an informal sanity check (not the AC5 proof, which is a Lab 2 non-goal) all eight rules fired on temporary violating files that were deleted afterwards.
- ESLint was also seen failing on a scratch file (`no-unused-vars`, `no-floating-promises`) before being committed.

## My feedback (verbatim)
> Make so pre-commit hook checks what is staged, not what is currently on the disk. Add ac11 for this issue.

| # | What was wrong (against which spec item) | Fix (input first, then output) | Commit |
| - | ---------------------------------------- | ------------------------------ | ------ |
| 1 | AC4 and the Design hooks line did not say what pre-commit judges. The hook checked the working tree, so a staged file with an error passed if the disk copy was fixed afterwards, and a clean staged file failed because of an unstaged edit. | Spec first: Design now says "of the staged content (the index), not the working tree" and **AC11** was added (never renumbered). Then the hook exports the index to a temp dir and runs the same npm scripts there (no stash, no new dependency). | spec `a6cc0e6`, hook `1581d0d` |

Verification against AC11 (throwaway files, deleted, nothing committed): a file staged with an unused variable and then fixed on disk was rejected by the hook and by a real `git commit` (exit 1, history unchanged); a clean staged file with an unformatted disk copy plus an unformatted tracked `src/main.ts` passed, and status, diff and file contents were byte-identical before and after the hook, with no stash entries. The previous hook version accepted the first case (exit 0), so the check can fail.
