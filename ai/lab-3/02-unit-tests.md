# 02 — Unit tests for BookingsService

## Step goal
Cover `src/bookings/bookings.service.ts` completely with unit tests (AC1, AC2).

## My input (verbatim)
> Yes, start tests

(Approval of the spec after the AC10 fix, see `01-spec.md`. The scope of this step comes from AC1 and AC2.)

## AI questions and my answers (verbatim)
None in this step.

## AI result
- `test/unit/bookings.service.spec.ts`: 40 tests. The service is built by hand over `InMemoryBookingsRepository`, `InMemoryEventsRepository`, `FakeClock` and the real `RequestContext` (no Nest container, no HTTP, no database). A small `RacingRepository` subclass makes the repository lose a race (`confirm`, `cancel` or `expire` return `null`) so the race branches are tested.
- `jest.unit.config.js`, `tsconfig.unit.json`, `npm run test:unit` (with `--coverage`): 100% statements, branches, functions and lines on `bookings.service.ts`, enforced by `coverageThreshold`. `check` runs it after `npm test`.
- `.gitignore` and `eslint.config.js` now ignore `coverage/` and `reports/` (the second is for the Stryker report, AC8).
- Commit `0b6eee9` (`test(bookings): cover BookingsService with unit tests at 100%`).
- Verification, real output:
  - `npm run test:unit` → 40 passed, 100 / 100 / 100 / 100.
  - AC2 `grep -rnE "@nestjs/testing|fastify|prisma|supertest|\.inject\(|fetch\(" test/unit` → nothing found.
  - `npm run check` → exit 0 (13 suites, 148 tests, then the unit run).
  - The tests were run once against seven broken copies of the service, and each made them fail: expiry `<=` → `<` (4 failed), no owner check (3), hold duration ignored (19), own confirmed seat treated as a repeat (1), cancel of `CONFIRMED` forbidden (1), expired confirm gives `InvalidState` (2), seat map ignores bookings (1). The service was restored afterwards (no diff).
- A problem on the way: the first run gave 91.83% branches, with lines 21–24 uncovered. Those are not source branches. With `isolatedModules` TypeScript emits a `typeof X === 'undefined' ? Object : X` ternary for every constructor parameter type, and Istanbul counts them. I did not loosen AC1. The unit run uses a type-aware compile (`tsconfig.unit.json` with `isolatedModules: false`), which does not emit them, and ignores ts-jest's note 151002 about it.
- Assumptions, to confirm at review:
  - The tests do not assert the text of log lines; the logger is silenced. Mutation testing will show what that leaves open.
  - One test pins a defensive fallback in `loadOwn` (the booking is returned as loaded when the expiry update and the re-read both find nothing). It is reachable only with a stub repository, because rows are never deleted.
  - AC1 and AC2 stay unticked in the spec until the whole lab is verified, as in Lab 2.

## My feedback (verbatim)
_Pending review._
