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

- Verification before ticking AC1–AC14, real output:
  - `docker compose stop postgres`, then `npm run test:all` → the container started (`Healthy`); unit 80 passed at 100% on `bookings.service.ts`; coverage run 27 suites / 300 tests passed with the branch thresholds met; E2E 2 suites / 8 tests passed; exit 0 (AC1, AC3, AC4, AC6, AC7).
  - `grep` for Nest testing, Fastify, Prisma and HTTP clients in `test/unit/`, and for `src/` in `test/e2e/` → no matches (AC2, AC5); the E2E test comparing `X-Request-Id` with the child's `processId` passed.
  - `npm run check` with the database stopped → exit 0 (15 suites / 218 tests, then 80 unit tests) (AC13).
  - `npm run mutation` earlier in this step: exit 0, 100.00, 8 min 57 s; `reports/` is ignored by git; `break` is 100; history shows `8c7a2a0` (report-only) before `ec13615` and `abdffa4` (thresholds) (AC8, AC10). I did not rerun it after the doc commits: only docs changed since.
  - AC9, AC11, AC12, AC14: the report, the audit, the ADRs and the checker setting are in commits `c8dbb9c`, `0f06d24`, `d412ccb`, `abdffa4`. I did not run `npm run mutation` for a third time to recount; the report's baseline (116 killed, 9 timeouts) and final (155 and 11) come from the saved runs, and the confirming run gave 156 and 10 with 0 survivors.
  - After the run: the database container is stopped, no `.stryker-tmp`, no extra worktree.
- All 14 criteria are ticked in the spec in the next commit.

## My feedback (verbatim)
None yet.
