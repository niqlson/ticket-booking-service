# 02 — Commitlint

## Step goal
Check commit messages locally and in CI with one config. Covers AC2; the CI job itself is step 05.

## My input (verbatim)
> Approve spec

## AI questions and my answers (verbatim)
None in this step (the scope list was settled in [01-spec.md](01-spec.md)).

## AI result
- `commitlint.config.js`: `@commitlint/config-conventional` with `type-enum` set to the 8 types. `scope-enum` takes fixed names only, so a small local rule `scope-allowed` accepts `events, bookings, infra, ai, deps, hooks, adr` and `lab-<N>`.
- `.githooks/commit-msg` runs commitlint on the message; `test/commitlint.spec.ts` (in `npm test`) rejects a message with no type, an unknown type, an unknown scope and `lab-x`, and accepts `docs(lab-4): x`, `fix(infra): x` and three more.
- `CLAUDE.md`, `coding-standards.md` and the hooks table in `checks.md` list the new scopes.
- Seen to fail: with `scope-allowed` turned off, the unknown-scope and `lab-x` cases fail (2 failed, 7 passed). The hook rejects `foo bar` with exit 1. The commits already on the branch pass `commitlint --from af114fc --to HEAD`.
- Commit `94d0461` (`chore(hooks): check commit messages with commitlint`).

## My feedback (verbatim)
