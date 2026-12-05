# 10 — Independent check steps

## Step goal
Make the `check` job report every failing check in one run, and give the audit branch the new workflow. Covers AC1 and AC4.

## My input (verbatim)
> In the check job, make it so each check step runs independently of the result of the others (keep setup steps like installing dependencies dependent so they still stop on failure). As a result, the run will show every check that failed. The ruleset already exists. Also, update audit/lab4-broken-ci from feat/lab4 after this change so the throwaway PR uses the updated workflow.

## AI questions and my answers (verbatim)
None.

## AI result
- Spec first: `caa0e0c`. Design: `check` runs each script of `npm run check` as its own step, even after an earlier one failed, and a failed install still stops the job. AC4 now expects the format, lint and test steps red in the same run; the "lint via `npm run lint`" workaround is gone. 1013 words.
- `a0ba66f` makes the `check` job run `checkout`, `setup-node` and `npm ci` (`id: install`) as before. Then come eight steps, `format:check`, `lint`, `typecheck`, `depcruise`, `prisma:validate`, `test`, `test:unit` and `build`, each with `if: ${{ !cancelled() && steps.install.conclusion == 'success' }}`. The order is the same as the `check` script, compared by script. `checks.md` says to keep the two in sync.
- `audit/lab4-broken-ci`: `feat/lab4` merged in (merge commit `52ce9e4`, no rebase, since history is never rewritten). The branch now differs from `feat/lab4` only by `aa35acb`.
- Checked on the branch, each step on its own: `format:check`, `lint` and `test` exit 1; `typecheck`, `depcruise`, `prisma:validate`, `test:unit` and `build` exit 0. `commitlint --from main --to HEAD` fails on `aa35acb` only; it ignores the merge commit.
- Note: the commit message of `a0ba66f` got a commitlint warning (not an error), because the line starting with `if:` in the body was read as a footer.
- Not pushed: on GitHub `feat/lab4` is at `9c80e9f` (PR #4, all four jobs green there).

## My feedback (verbatim)
