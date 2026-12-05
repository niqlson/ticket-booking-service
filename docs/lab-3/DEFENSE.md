# DEFENSE — Lab 3: Testing

**AI use:** this lab was done with an AI assistant (AI variant of the Definition of Done). Trail: [`ai/lab-3/`](../../ai/lab-3/).

**1. What I asked the AI for.** I asked AI to make sure that unit tests fully cover Booking service, integration tests run on real db, and e2e runs on real built app over http. I also asked for a command that starts the db and runs all test levels, plus a separate command for stryker mutation tests. Lab 3 counts as done when all tests pass green and every surviving mutant is classified in the report. Spec: [`spec.md`](spec.md).

**2. Top-3 discrepancies I found and fixed** (AI output ↔ spec):

| # | What was wrong (against which spec item) | My trail | Fix (commit) |
|---|---|---|---|
| 1 | AC10 — Keeping 85% in spec.md was dangerous because ai could try to use nonsensical things just to reach this particular percentage. That's why I asked ai to put real number here that appeared after running tests. | [`ai/lab-3/01-spec.md`](../../ai/lab-3/01-spec.md) · feedback | `8d229dd` |
| 2 | AC7 — I asked ai to add an actual test for rejecting invalid HOLD_TTL_SECONDS, because previously ai wanted to just leave a message about it in the report. | [`ai/lab-3/04-test-all.md`](../../ai/lab-3/04-test-all.md) · feedback | `2f1b464` |
| 3 | AC11 — The case I agreed on for audit item 1 was pipe that accepts array for seatid. Unfortunately, ai dropped it without my knowledge and replaced it with different case. I kept case ai chose, but made it write in audit.md about the replacement. | [`ai/lab-3/06-audit-and-docs.md`](../../ai/lab-3/06-audit-and-docs.md) · feedback | `492aae1` |


**3. Key decision:** For e2e chose option a, this is where built app runs as a separate process. I thought about b but it is one of the main tasks for lab4, so doing it now felt like too soon. c would run in the same process as tests, which is basically what my integration tests already do. With a tests would run on real build on a live port over http, and that's kind of the whole point of e2e. See [ADR 0007](../adr/0007-e2e-on-the-built-app.md).

**4. Verification:** `npm run test:all` with the database container stopped → it starts the container, exit 0 (unit: 80 tests, 100% on `bookings.service.ts`; merged coverage run: 300 tests, branch thresholds met; E2E: 8 tests); `npm run mutation` → mutation score 100% at `break: 100` (5 files, 166 type-valid mutants; Prisma repositories not mutated), exit 0; on commit `abdffa4` (later commits change docs only). The mutation score changed from 75.30% to 100%, and 41 gaps were fixed. It confirmed that 100% coverage doesn't mean the tests catch bugs, since the audit found 3 real ones that old green tests missed. Details: [`mutation-report.md`](mutation-report.md), [`audit.md`](audit.md).
