# 06 — Audit, ADRs and documentation

## Step goal
Write the audit of three bugs the old tests missed, the two ADRs, and the README and `checks.md` updates; verify every acceptance criterion (AC11, AC12, AC13, AC14, and the check of AC1–AC10).

## My input (verbatim)
> Yes, go on

(After I reported that the TypeScript checker changed the mutation numbers and proposed to write the audit, ADRs and docs, then verify and tick the ACs.)

## AI questions and my answers (verbatim)
None in this step.

## AI result
- `docs/adr/0006-stryker-for-mutation-testing.md`, `docs/adr/0007-e2e-on-the-built-app.md`: commit `d412ccb`. Options are the ones you named in your answer to the spec questions (Stryker, PIT, mutmut, cosmic-ray; built app as a process, Docker, in-process); each rejection has the reason you gave.
- `README.md`, `docs/standards/checks.md`: commit `1c7452f` (levels, `test:all`, `mutation`, coverage).
- `docs/lab-3/mutation-report.md` rewritten with the type-checked numbers: commit `c8dbb9c`.
- `docs/lab-3/audit.md`: commit `0f06d24`. Three bugs, each applied to the old suite (`78f8dae`, green) and to the current one (red), each from a surviving mutant that compiles.
- `docs/lab-3/spec.md`: AC14 added (compile-invalid mutants leave the score), "TypeScript checker" in the Mutation bullet.
- Problems: my first version of audit bug 1 was `if (false)`, which does not compile (TS18046), and the old suite failed on the tsc build in a startup test, not on a behaviour test. I replaced it with `status > 500`, which compiles, and the old suite passes.

## My feedback (verbatim)
None yet.
