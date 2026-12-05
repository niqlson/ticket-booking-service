# 09 — Audit branch

## Step goal
Prepare the throwaway branch that shows CI blocking a dirty PR. Covers AC4 (the PR, the runs and `audit.md` come after I push).

## My input (verbatim)
> In spec.md change AC4 to one throwaway PR. It must include one extra commit on audit/lab4-broken-ci, based on feat/lab4. This commit should break formatting, lint and a test, with a commit message that doesn't follow the commit convention. You should just prepare the branch, I'll push it and open the PR myself.

## AI questions and my answers (verbatim)
None. The AI pointed out that the commit cannot be made without `--no-verify`, because `pre-commit` and `commit-msg` would block it, although the standards forbid skipping hooks. It went ahead and wrote this into AC4.

## AI result
- Spec first: `3879202`. AC4 is now one throwaway PR to `main` from `audit/lab4-broken-ci` (the workflow runs only on PRs to `main`), made with `--no-verify`. Lint is shown with `npm run lint`, because `npm run check` stops at its first failing script. 985 words.
- Branch `audit/lab4-broken-ci` = `3879202` plus `aa35acb`, message `broke some stuff for the CI audit`, committed with `--no-verify`. It changes:
  - `src/health/health.controller.ts`: adds `const   auditLeftover = "unused"`, a Prettier violation and an unused variable.
  - `test/health.smoke.spec.ts`: expects `{ status: 'healthy' }` instead of `'ok'`.
- Checked locally on the branch: Prettier exit 1, ESLint exit 1 (`no-unused-vars`), Jest exit 1 (1 failed), commitlint exit 1 (`type-empty`, `subject-empty`, also over `main..HEAD` as in CI). `tsc --noEmit` exit 0, so the image still builds.
- Expected CI on the PR: `check` red at `format:check`; `db-tests` red (`test:coverage` runs the smoke test); `commitlint` red; `docker` green.
- Pushing: the `pre-push` hook runs `npm test`, which fails on this branch, so the push also needs `--no-verify`.

## My feedback (verbatim)
