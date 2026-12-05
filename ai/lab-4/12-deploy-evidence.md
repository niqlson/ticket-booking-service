# 12 — Deploy evidence and AC10

## Step goal
Record the first deploy and staging over the internet, and move AC10's evidence to where it can exist. Covers AC8, AC9 and AC10 (spec change). Branch `feat/lab4-evidence` from `main` at `c5fd612`, since PR #4 is merged.

## My input (verbatim)
> The deploy re-run is green: https://github.com/niqlson/ticket-booking-service/actions/runs/47564533120/job/145819945146
>
> Add AC8 and AC9 evidence to audit.md. AC10 doesn't work as it's written right now because the evidence only exists after the merge that brings audit.md to main. Change AC10 so the evidence is the second PR's merge deploy, and I'll link it in a comment on that PR. Update AC10 in spec.md first.

## AI questions and my answers (verbatim)
None.

## AI result
- Spec first: `6d1e66a`. AC10's evidence is now the `deploy` run of the second PR's merge: its `wait-for-version.sh` log shows the old SHA, then the new one, with no non-2xx answer. You link it in a comment on that PR. The old AC10 also asked for the free-tier setting to be confirmed in the dashboard and noted in `audit.md`. The new wording takes the poll log itself as proof that the health check held traffic back. 1033 words.
- Read through `gh`:
  - Run 47564533120 (`push` to `main`, `c5fd612`). Attempt 1: `deploy` failed with the "set the secret and variable" message, after pushing the image. Attempt 2: `deploy` green; the hook answered 200, and the first poll already returned `c5fd612`.
  - The GitHub deployment to `staging` (success, with its URL).
- Checked staging with `curl` at 20:47:53 UTC: `/version` returned `c5fd612`, `/health` and `/ready` 200, and `/events` the two seeded events.
- `dc61e0a` adds sections 3 to 5 of `audit.md`:
  - **3 (AC8):** both attempts and the abridged log. It also says plainly that the first poll already matched, because the service was created from the image attempt 1 pushed, so the run does not show a switch between versions. Plus the check for no staging `DATABASE_URL` and no SSH.
  - **4 (AC9):** the `curl` output.
  - **5 (AC10):** a pointer to the PR comment.

  The README gets the staging URL.
- `b6c1b19`: AC8 and AC9 ticked.

## My feedback (verbatim)
