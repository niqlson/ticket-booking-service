# Lab 3 mutation report

Reproduce: `npm run mutation` (StrykerJS 10.1.1, Jest runner). It takes about 25 minutes and needs no database. Stryker runs with one worker and restarts its test runner every 50 mutants, because the Jest ESM runner grew to about 4 GB. The HTML report goes to `reports/mutation/mutation.html` (not committed). The run fails below 99.35% (`thresholds.break`, the score of the final run).

**Scope:** `bookings.service.ts`, `hold-booking.pipe.ts`, `retry.ts`, `db-errors.ts`, `all-exceptions.filter.ts` (310 mutants), over the tests that need no database. **Left out:** the Prisma repositories: their mutants can only be killed by the database tests, and a full Stryker run over that suite is not practical (the no-database suite alone already takes 25 minutes for 310 mutants). Their behaviour is covered by the integration and E2E levels, not by mutation testing.

Score = (killed + timeouts) / all mutants. A timeout is a mutant that made the tests hang (a loop that never ends, a promise that never resolves): detected.

## Scores

| File | Mutants | Baseline | Final |
| --- | --- | --- | --- |
| `bookings.service.ts` | 102 | 78.43% (22 survived) | **100%** |
| `hold-booking.pipe.ts` | 22 | 86.36% (3) | **100%** |
| `all-exceptions.filter.ts` | 36 | 77.78% (7 survived, 1 uncovered) | **100%** |
| `db-errors.ts` | 130 | 75.38% (23 survived, 9 uncovered) | **98.46%** (2 survived) |
| `retry.ts` | 20 | 80.00% (4) | **100%** |
| **All** | **310** | **77.74%** (227 killed, 14 timeouts, 59 survived, 10 uncovered) | **99.35%** (296 killed, 12 timeouts, 2 survived) |

**The first run was wrong.** Commit `8c7a2a0` ran Stryker with its default `--findRelatedTests`: Jest could not tell which tests reach `hold-booking.pipe.ts` through the Nest controllers, so no test ran for its 22 mutants and the score was 69.03%. Commit `78f8dae` turned that off (`jest.enableFindRelatedTests: false`); the 77.74% above is the real baseline.

## What the 69 baseline survivors were

All 69 (59 survived, 10 without coverage) were read against the code. 67 were real gaps in the tests and were fixed; 2 are equivalent.

| Group | Mutants | Class | Why | Fixed by |
| --- | ---: | --- | --- | --- |
| Pipe: `null` body, an array holding a uuid as `seatId`, the 400 message | 3 | real gap | A `null` body made `'seatId' in null` throw (a 500, not 400); `{seatId: [uuid]}` passed the check because a regex coerces an array to its string | `e345a64` |
| Retry: backoff `20·n + jitter`, the default wait | 4 | real gap | The old test only checked `wait > 0`; it could not tell growing waits from shrinking ones, or a missing wait | `0d73a68`, `75e055e` (jitter) |
| `db-errors`: kinds and socket codes never listed, whole-string SQLSTATE match, non-Prisma and `null` errors, non-string SQLSTATE and message, initialization error, `errorCode` (no test at this level) | 32 → 30 | real gap | Pure functions with branches nobody called | `42f3b36`, `9fef81c` |
| Filter: `HTTP_ERROR` code, 500 message, `error` vs `warn` log level, log fields | 8 | real gap | Only 400, 404 and the domain errors were tested; nothing read the log | `4494c48` |
| Service log entries (`seat held`, `booking confirmed`, ...) and the blocks around them | 12 | real gap | No test read the log, so dropping the `bookingId` from a line, or the line itself, passed | `eaff93e` |
| Service messages (`Booking not found`, `A X booking cannot be ...`) | 3 | real gap | Texts that go to the client were never asserted | `eaff93e` |
| Service guards before a write (`status === 'HELD'`, `status === 'CONFIRMED'`, `expiresAt <= now`) | 6 | real gap | The repository's conditional update hides a wrong guard (it returns `null`), so the result is the same; only a counter on the repository calls shows an extra write | `eaff93e` |
| Service `??` → `&&` after a lost expiry race | 1 | real gap | Another request expires the same hold first: the booking must be re-read as `EXPIRED`, not returned as the stale `HELD` | `eaff93e` |
| `db-errors` L70 and L94: `typeof x === 'string' && SET.has(x)` → `true && SET.has(x)` | 2 | equivalent | see below | none |

## Survivors of the final run

| # | Mutant | Class | Reason |
| --- | --- | --- | --- |
| 245 | `db-errors.ts:70` `typeof code === 'string'` → `true` | equivalent | `SOCKET_ERROR_CODES` is a `Set` of strings, so `has()` is `false` for any value that is not a string: the guard changes nothing |
| 276 | `db-errors.ts:94` `typeof kind === 'string'` → `true` | equivalent | The same: `UNREACHABLE_KINDS.has(kind)` is `false` for a non-string `kind` |

There is no mutant classed *acceptable*: none was left alone for being too contrived or too costly. Three of the baseline mutants (`typeof originalCode` in `sqlState` and in `isUnavailable`, `typeof originalMessage`) only differ for inputs the pg adapter never sends (a number, an array); I wrote a small test for each instead of excusing them.

## 12 timeouts

`bookings.service.ts` L66 and L114, `all-exceptions.filter.ts` L35, L49 and L59, `db-errors.ts` L37 and L92, `retry.ts` L13 and L22 (×4: `attempt--` and three emptied blocks). Stryker stops a mutant run that goes over its time limit and counts it as detected, so none of them is a survivor. The five in `retry.ts` are plainly a loop that never ends or a promise that never resolves; I did not look into why the other eight time out.

## Not covered by mutation testing

The Prisma repositories (see Scope), `main.ts`, the modules and the logging hooks. Gaps found by coverage instead of mutation: `bookings.config.ts` rejecting an invalid `HOLD_TTL_SECONDS` (fixed in `2f1b464`).
