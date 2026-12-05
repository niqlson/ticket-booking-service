# 14 — Audit top-3 matched to DEFENSE

## Step goal
Make the top-3 table in `docs/lab-4/audit.md` list the same three discrepancies as my `DEFENSE.md`. Covers the lab's Definition of Done (audit top-3); no criterion changes.

## My input (verbatim)
> Make fixes table in audit.md match the top 3 in my DEFENSE.md.

## AI questions and my answers (verbatim)
None.

## AI result
- `DEFENSE.md` (`94b3522`, written by me) lists: 1. `/ready` → `/health` (AC13); 2. independent check steps (AC4); 3. AC10 evidence moved to the second PR's merge deploy. The audit had the same row 1, but row 2 was the switch to a single audit PR and row 3 the independent check steps.
- `d2e3ba1`:
  - Row 1 keeps its content and is now labelled AC13, with the commits annotated as in DEFENSE.
  - Row 2 is the independent `check` steps (AC4): `caa0e0c`, `a0ba66f`.
  - Row 3 is the AC10 change: `6d1e66a`.
  - The trail links point to logs 08, 10 and 12, plus a link to DEFENSE.

  The single-audit-PR change stays in section 1 and in [09-audit-branch.md](09-audit-branch.md); it is just not in the top 3.

## My feedback (verbatim)
