# ADR 0008: GitHub Actions for CI, commitlint for commit messages

- Status: Accepted
- Date: 2026-12-05

## Context and problem statement

Lab 4 asks for CI that checks style, lint, the build, the tests and Conventional Commits on every PR, and blocks the merge to `main` while any of it is red. Until now every check was local (`npm run check`, the Git hooks). Which CI service runs the checks, and what checks the commit messages?

## Decision drivers

- The repository is on GitHub, and the merge has to be blocked there: a ruleset can require only checks that report to GitHub.
- The checks already exist as npm scripts; CI should call them, not reimplement them.
- The integration and E2E tests need a PostgreSQL, but the CI runner must not reach the staging or prod database.
- The author accepted the AI's suggested default for both questions (GitHub Actions; commitlint) without comparing other tools. The decision was made without a deep analysis and can be revisited.

## Considered options

1. GitHub Actions running the npm scripts, with commitlint (`@commitlint/config-conventional` plus the project's types and scopes) in CI and in a `commit-msg` hook

No other CI service or commit-message checker was weighed: GitHub Actions was the default for a GitHub repository, and commitlint the default checker for Conventional Commits.

## Decision outcome

Chosen option: **GitHub Actions with commitlint (1)**, because it reports straight to the PR, a ruleset can require its jobs by name, and a PostgreSQL service container gives the database tests a throwaway database on the runner itself.

Four jobs run on every PR: `check` (`npm run check`), `db-tests` (`test:coverage`, `test:e2e`), `docker` (image build and a start on an empty database) and `commitlint` (every commit of the PR). The `deploy` job is in [ADR 0009](0009-render-and-neon-for-staging.md).

### Consequences

Good:

- CI runs exactly what a developer runs locally; `checks.md` stays the one list of checks.
- The database tests in CI use a throwaway service container on the runner, so the runner holds no staging credentials.
- One commitlint config serves the local hook and CI, so a message that passes locally passes in CI.
- The job names are the required checks of the `main` ruleset.

Bad:

- Tied to GitHub: moving the repository means rewriting the workflow.
- Renaming a job silently drops it from the required checks until the ruleset is edited too.
- `npm ci` runs in three jobs; the npm cache helps, but each job still installs.
- commitlint is two more devDependencies, and the `lab-<N>` scope needs a small custom rule, since `scope-enum` takes fixed names only.
- Commit messages are checked only on PRs. GitHub writes the merge commits on `main`, and commitlint ignores those anyway.

Revisit if: the repository leaves GitHub, or the free Actions minutes stop being enough.

## Pros and cons of the options

### 1. GitHub Actions with commitlint (chosen)

- Good: native PR status checks and rulesets, service containers for PostgreSQL, free for a public repository, one config for the hook and CI.
- Bad: vendor lock-in to GitHub, YAML that can only be tested by pushing, extra dependencies for commitlint.
