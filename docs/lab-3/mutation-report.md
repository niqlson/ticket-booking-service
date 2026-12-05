# Lab 3 mutation report

Reproduce: `npm run mutation` (StrykerJS 10.1.1 with the Jest runner and the TypeScript checker, [ADR 0006](../adr/0006-stryker-for-mutation-testing.md)). It takes about 9 minutes and needs no database. Stryker runs with one worker and restarts its test runner every 50 mutants, because the Jest ESM runner grew to about 4 GB. The HTML report goes to `reports/mutation/mutation.html` (not committed). The run fails below 100% (`thresholds.break`, the score of the final run).

**Scope:** `bookings.service.ts`, `hold-booking.pipe.ts`, `retry.ts`, `db-errors.ts`, `all-exceptions.filter.ts` (310 mutants), over the tests that need no database. **Left out:** the Prisma repositories: their mutants can only be killed by the database tests, which would make a run far too slow. Their behaviour is covered by the integration and E2E levels.

**Score** = (killed + timeouts) / valid mutants. A timeout is a mutant run that went over its time limit: detected. A *valid* mutant is one that compiles: **144 of the 310 mutants (46%) do not compile** (for example removing a `typeof x === 'string'` guard leaves `x` as `unknown`), so `tsc` already rejects them. The TypeScript checker marks them `CompileError` and they leave the score; they are not classified one by one.

## Scores

| File | Valid mutants | Baseline | Final |
| --- | ---: | --- | --- |
| `bookings.service.ts` | 56 | 67.86% (18 survived) | **100%** |
| `hold-booking.pipe.ts` | 2 | 50.00% (1) | **100%** |
| `all-exceptions.filter.ts` | 25 | 72.00% (6 survived, 1 uncovered) | **100%** |
| `db-errors.ts` | 67 | 83.58% (9 survived, 2 uncovered) | **100%** |
| `retry.ts` | 16 | 75.00% (4) | **100%** |
| **All** | **166** (144 do not compile) | **75.30%** (116 killed, 9 timeouts, 38 survived, 3 uncovered) | **100%** (155 killed, 11 timeouts, 0 survived) |

The baseline is the test suite of commit `78f8dae` (before any strengthening), run with the final Stryker configuration. The killed/timeout split of a few mutants changes between runs with the machine's load (a confirming run gave 156 and 10); the sum, and the 0 survivors, do not.

**How the numbers moved.** The score first looked different because of two tool problems, found on the way:

| Run | Score | What was wrong |
| --- | ---: | --- |
| `8c7a2a0` first run | 69.03% | Stryker's default `--findRelatedTests` ran no test for `hold-booking.pipe.ts` (only the Nest controllers reach it), so its 22 mutants all counted as survived |
| `78f8dae` related-tests off | 77.74% | Compile-invalid mutants were still counted (killed or survived by accident) |
| after strengthening, no checker | 99.35% | The same: 2 "equivalent" survivors were in fact compile errors |
| `abdffa4` with the TypeScript checker | baseline 75.30% → **100%** | the figures in this report |

## The 41 baseline survivors

All 41 valid survivors (38 survived, 3 without coverage) were read against the code. All 41 are real gaps in the tests and were fixed; none is equivalent and none was left as acceptable.

| Group | Mutants | Class | Why it survived | Fixed by |
| --- | ---: | --- | --- | --- |
| Service log entries (`seat held`, `booking confirmed`, `booking cancelled`, `hold expired`, ...) and the `if (confirmed !== null)` blocks that write them | 10 | real gap | No test read the log, so dropping a line, or its `bookingId`, passed | `eaff93e` |
| Service messages (`Booking not found`, `A X booking cannot be ...`) | 3 | real gap | Texts that go to the client were never asserted | `eaff93e` |
| Service guards before a write (`status === 'HELD'`, `HELD or CONFIRMED`, `expiresAt <= now`) | 5 | real gap | The repository's conditional update hides a wrong guard (it returns `null`), so the result is the same; only a counter on the repository calls shows the extra write | `eaff93e` |
| Pipe: the 400 message | 1 | real gap | Not asserted | `e345a64` |
| Filter: `HTTP_ERROR` code for any other HTTP error | 2 | real gap | Only 400, 404 and the domain errors were tested | `4494c48` |
| Filter: the 500 message `Internal server error` | 1 | real gap | The test only checked that the secret was not leaked | `4494c48` |
| Filter: `error` vs `warn` log level and fields (`status >= 500`) | 4 | real gap | Nothing read the log | `4494c48` |
| `db-errors`: adapter kind `ConnectionError`, socket codes `ETIMEDOUT`, `EPIPE`, `EAI_AGAIN`, `UNKNOWN` | 5 | real gap | Listed in the code, never in a test | `42f3b36` |
| `db-errors`: SQLSTATE regex anchors (`^`, `$`) | 2 | real gap | Only exact states were tried, never a prefixed or longer one | `42f3b36` |
| `db-errors`: closed-to-connections needs code `55000` and its message | 2 | real gap | Only `55000` was tried | `42f3b36` |
| `db-errors`: Prisma initialization error is unavailable | 2 | real gap | Never built in a test | `42f3b36` |
| Retry: default wait, backoff `20·n`, and the jitter | 4 | real gap | The old test only checked `wait > 0`, which a shrinking or missing wait also satisfies | `0d73a68`, `75e055e` (jitter) |

## Survivors of the final run

None: 0 survived of 166 valid mutants (AC9: the listed count equals the survivors of the final run).

An earlier run, without the TypeScript checker, left 2 survivors in `db-errors.ts` (`typeof code === 'string'` and `typeof kind === 'string'` replaced by `true`). I had called them equivalent (`Set.has` is false for a non-string anyway). They do not compile, so they are not valid mutants and the checker removes them.

## What the compile-invalid mutants changed

Some tests I added early target mutants that turned out not to compile: a `null` body and an array `seatId` in the pipe, a non-string SQLSTATE or message in `db-errors`, a lost expiry race read as `&&` in the service. They do not move the score. They stay as regression tests of runtime behaviour for inputs that are typed `unknown` (they come from the request or from the pg adapter), where the compiler cannot help.

## 11 timeouts in the final run

`all-exceptions.filter.ts` L49, L51 and L59, `db-errors.ts` L61 and L79, `retry.ts` L13, L22 (×2), L23, L25 and L26. Stryker stops a mutant run that goes over its time limit and counts it as detected, so none is a survivor. Several in `retry.ts` are plainly a loop that never ends or a promise that never resolves; I did not look into why the others time out.

## Not covered by mutation testing

The Prisma repositories (see Scope), `main.ts`, the modules and the logging hooks. A gap found by coverage instead of mutation: `bookings.config.ts` rejecting an invalid `HOLD_TTL_SECONDS` (fixed in `2f1b464`).
