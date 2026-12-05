# Lab 3 audit: three bugs the green tests missed

Each bug below was found by a surviving mutant ([mutation report](mutation-report.md)), chosen from the 41 valid survivors because it changes behaviour a user or an operator would notice. Each one compiles (`tsc --noEmit` exits 0 with it), so the compiler would not catch it either.

**How each was checked.** *Old suite:* a worktree at `78f8dae` (the tests before any strengthening), the bug applied, `npm test` (the tests that need no database). *New suite:* the same bug applied to the current tree (`HEAD`), the same command. The bug is then reverted; no bug is in the repository.

```bash
git worktree add ../tb-old 78f8dae   # then apply the diff there and run: npm test
```

| # | Bug | Old suite (`78f8dae`) | New suite (`HEAD`) | Strengthening |
| --- | --- | --- | --- | --- |
| 1 | The filter logs a plain 500 as a warning | 14 suites, 162 tests: **passed** | 1 failed | `4494c48` |
| 2 | The service returns a stale `HELD` after losing an expiry race | 14 suites, 162 tests: **passed** | 1 failed | `eaff93e` |
| 3 | The retry backoff shrinks instead of growing | 14 suites, 162 tests: **passed** | 2 failed | `0d73a68`, `75e055e` |

## 1. A 500 is logged as a warning (`all-exceptions.filter.ts`)

```diff
-    if (status >= 500) {
+    if (status > 500) {
```

**Impact.** Every unexpected error is a `500`, so with this bug it takes the `warn` branch: the line says `request refused`, not `request failed`, and the stack trace is never logged. An operator who watches for `error` lines sees nothing, and the cause of the failure is lost. Only `503` would still be logged as an error.

**Why the old suite stayed green.** It checked the response of a 500 (status, code, no leaked message), never the log. The mutant is `158` in the baseline run.

**New test** (`test/error-handling.spec.ts`): *logs a 500 as an error with its status, code and processId*, plus *logs a refused request as a warning with the reason* for a `409` and a `403`. With the bug, the first fails: no `request failed` line at level 50.

**What was agreed, and what replaced it.** The case agreed for item 1 was in the pipe: `HoldBookingPipe` accepting an array as `seatId`, found by the survivor that removes the `typeof value.seatId === 'string'` check (mutant `126` in the baseline run; fixed by `e345a64`, tests *rejects an array holding a valid uuid* and *rejects an object that prints as a uuid*). It was replaced by the filter case above, without asking first. Why:

- With that check removed the file does not compile: `tsc` reports TS2345 (`unknown` is not assignable to `string`) at `return { seatId: value.seatId }`. This is the compile-invalid kind of mutant the TypeScript checker leaves out of the score ([report](mutation-report.md)).
- So the "old suite stayed green" proof failed. The old suite (`78f8dae`) had 1 failed test out of 162, the start-up test that builds the app with `tsc`, and no pipe test failed. That failure is the compiler, not a test that missed the bug. The bug could not be shown as "green tests missed it".
- I replaced it with `status > 500`, a survivor that compiles, and the old suite passes (14 suites, 162 tests).

The array bug is real: a client sending `{"seatId": ["<uuid>"]}` was accepted before `e345a64`, because the unit tests never sent an array. It is only that this exact mutation cannot be run as written, so this audit does not use it as a proof. A type-valid version would need a cast, for example `String(value.seatId)`, which I did not try.

## 2. A lost expiry race returns the stale booking (`bookings.service.ts`)

```diff
-      return (await this.bookings.expire(id, now)) ?? (await this.bookings.findById(id)) ?? booking;
+      return (await this.bookings.expire(id, now)) ?? booking;
```

**Impact.** Two requests read the same hold just after its time ran out. The first one sets it to `EXPIRED`. The second one's update finds nothing to change (`null`), and with the bug it answers with the booking as it first loaded it: `HELD`, for a booking that is already `EXPIRED` and can no longer be confirmed. The original code reads it again and answers `EXPIRED`. (The surviving mutant, `109`, wrote the same thing as `&&`; it does not compile, so the diff above, which behaves the same in this case and does compile, is the bug I tested.)

**Why the old suite stayed green.** It tested the case where the update finds nothing and the row still says `HELD`, so a re-read and the stale copy are the same booking. No test made the other request win first.

**New test** (`test/unit/bookings.service.spec.ts`): *a lost race with expiry shows the booking as another request left it, not as it was first read*. A hook on the fake repository expires the row between the read and the update; with the bug the answer is `HELD`.

## 3. The retry backoff shrinks (`retry.ts`)

```diff
-      await sleep(BACKOFF_MS * attempt + Math.random() * BACKOFF_MS);
+      await sleep(BACKOFF_MS / attempt + Math.random() * BACKOFF_MS);
```

**Impact.** The documented backoff is 20 ms, 40 ms, 60 ms plus jitter, so transactions that deadlocked give each other room. With the bug the waits are 20, 10 and 7 ms plus jitter: each retry comes sooner than the last, which makes a second collision more likely under exactly the load that caused the first.

**Why the old suite stayed green.** *reports each retry and waits before it* asserted `waits.every((ms) => ms > 0)`, which 20, 10 and 7 satisfy, as does any other positive number. The jitter had no test at all. Mutants `318`, `319`, `320`, and `301` (no real wait without an injected `sleep`) were all in the baseline.

**New tests** (`test/retry.spec.ts`): *waits 20 ms, 40 ms and 60 ms plus up to 20 ms of jitter before the retries* (the ranges), *adds jitter of up to 20 ms taken from Math.random* (`Math.random` fixed at 0.5, so the waits must be exactly 30 and 50), and *really waits when no sleep is given*. With the bug, the first two fail.
