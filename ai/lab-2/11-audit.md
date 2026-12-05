# 11 — Audit

## Step goal
Write `docs/lab-2/audit.md`: top-3 shortcuts or edge cases, the N+1, behavior on failures. Covers the audit part of AC12.

## My input (verbatim)
> I chose these three for the audit.
>
> The utc rule is not enforced anywhere in the project, creating prisma clients with createPgAdapter is just a rule that can be broken. A direct PrismaClient might bring back the bug with the timezone.
>
> Because of lazy expiry, which is used in the project, rows with a HELD value do not change this value until someone touches the seat again, so anything reading the raw table directly sees stale statuses.
>
> Prisma migrate diff is proposing to drop and recreate the partial index, which means any future prisma migrate dev will generate that noise.

(The same message asked for the `processId` fix; it is logged in `03-logging.md`.)

## AI questions and my answers (verbatim)
None.

## AI result
- `80167f4` `test(bookings)`: `test/db/lazy-expiry.db.spec.ts` shows the stale status (seat map says free, the table says `HELD`, a `GET` by the owner sets `EXPIRED`). It documents a limit and does not guard a requirement.
- `8ad4bb2` `docs`: `docs/lab-2/audit.md` with your three items, the N+1 table and a failure table. A later commit fixes two wording points in it (see the git log).

Evidence I gathered for the audit, by running it:
- A probe `new PrismaClient({ adapter: new PrismaPg(...) })` in `src/infra/prisma/` passes `depcruise` and lint; the same file in `src/events/` fails `prisma-only-in-repositories`. The probe files were removed.
- On a scratch database `prisma migrate diff` prints the `DROP INDEX` / `CREATE UNIQUE INDEX` pair; the stored predicate is `status = ANY (ARRAY[...])`. The scratch database was dropped.
- N+1: 3 queries for 10 and for 200 seats; 12 for 10 seats with the per-seat mutant (200 seats: 202 by arithmetic, not run).

Things to confirm at review:
- The three "Decision (author)" lines say "none recorded yet". I did not invent decisions; you decide whether to fix item 1 (a lint rule) or 3 (a check on migrations) or accept them.
- The N+1 is described as avoided by design, with the mutant as proof, because no N+1 was ever committed.
- Two cells of the failure table are my reading of the code and not tested: a lock wait that reaches the statement timeout, and a wrong password mid-request.

## My feedback (verbatim)
> Audit decisions:
>
> 1. Accepted, dependency rules already block prisma outside src/infra/prisma/, so only the database infra folder itself can mess this up.
> 2. Accepted, the app still works fine using expiresAt, only raw sql queries see old statuses, and a background sweeper is out of scope anyway.
> 3. Accepted, current migrations are fine and the extra drop/recreate lines only pop up when generating new ones, easy enough to delete by hand.

All three are recorded under "Decision (author)" in the audit; nothing in the code changed. One point of accuracy: item 1 says only the infra folder can create a client, but my probe showed that repositories and tests are outside the rule's reach as well (the rule allows `*.repository.ts` to import Prisma). I added that as a note in the audit and did not change your decision.
