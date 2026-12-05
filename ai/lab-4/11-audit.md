# 11 — CI audit

## Step goal
Write down the evidence that CI blocks a dirty PR. Covers AC4, and AC1 and AC3, which the same runs show.

## My input (verbatim)
> I closed the audit PR, everything worked as expected: https://github.com/niqlson/ticket-booking-service/pull/5.

## AI questions and my answers (verbatim)
None.

## AI result
- Read through `gh`: the PR (closed 20:00 UTC, unmerged, merge state `BLOCKED`), run 47562427863 and its job and step conclusions, `--log-failed` for the failing lines, `rules/branches/main` and the ruleset (`active`, `current_user_can_bypass: never`), and PR #4's latest run (47562103846 on `520f606`, all four jobs green).
- What the runs show: in `check`, `format:check`, `lint` and `test` were red in one run and the other five steps green. `db-tests` failed on the smoke test, `commitlint` on `aa35acb` only (`type-empty`, `subject-empty`), and `docker` passed.
- `docs/lab-4/audit.md` (`aea2b59`): the PR, the diff, the per-job and per-step results with the failing lines, the ruleset, the comparison with PR #4, and the top-3 review fixes from steps 08–10. AC8 and AC10 are listed as still to add. README links the audit.
- `ca88e5a`: AC1, AC3 and AC4 ticked. The other criteria are not ticked yet; they get a final verification pass.

## My feedback (verbatim)
