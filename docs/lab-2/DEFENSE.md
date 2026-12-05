# DEFENSE — Lab 2: Working application, prototype then database

**AI use:** this lab was done with an AI assistant (AI variant of the Definition of Done). Trail: [`ai/lab-2/`](../../ai/lab-2/).

**1. What I asked the AI for.** I asked ai to start writing code in src folder. First to build a prototype on static in-memory data, and then use the real one. Also, create request tracing using native node js AsyncLocalStorage on every log. Also pointed out the double-booking problem and chose the best way to avoid it. Spec: [`spec.md`](spec.md).

**2. Top-3 discrepancies I found and fixed** (AI output ↔ spec):

| # | What was wrong (against which spec item) | My trail | Fix (commit) |
|---|---|---|---|
| 1 | AC14 — I told ai to make it so expiry doesn't depend on the database's timezone setting, and to try using timestamps with time zone for columns related to time. That uncovered a prisma pg adapter bug where all connections were assumed to be utc. In the end, ai added ac14 to the spec, converted the columns, pinned connections to utc, and verified it with db tests under a non-utc timezone. | [`ai/lab-2/05-database-foundation.md`](../../ai/lab-2/05-database-foundation.md) · [`ai/lab-2/06-timestamptz.md`](../../ai/lab-2/06-timestamptz.md) · added AC14 | `d71494a`, `bc11035` (spec), `ccb4df4` |
| 2 | AC6 — The app accepted any valid X-Request-Id sent by the client as its own processId, so two concurrent requests with the same id shared one processId in the logs against ac6, and I had ai fix it so we always generate our own processId and log the client X-Request-Id separately. | [`ai/lab-2/03-logging.md`](../../ai/lab-2/03-logging.md) · audit feedback | `628392c` (spec), `9195ce9` |
| 3 | AC10 — New module folders escaped the dependency-cruiser boundary rule that was found in lab 1, so I closed it in lab 2 so every module folder is covered by the layer checks. | [`ai/lab-2/01-spec.md`](../../ai/lab-2/01-spec.md) · answer 19 | `47af188` |

**3. Key decision:** Postgresql is the best choice here, because it provides the strongest data integrity guarantees: transactions, row locks, and partial unique indexes. Double-booking is a major problem, so it's best to be extra certain about completely removing the possibility of it. My expertise with postgres is far greater than with other options. I also considered sqlite (single writer, no row locks), mysql (no partial unique indexes), and mongodb (not relational). See [ADR 0005](../adr/0005-postgresql.md).

**4. Verification:** `npm run check` with no database → exit 0 (108 tests, 0 dependency violations); `npm run db:up`, then `npm run test:db` → exit 0 (12 suites, 82 tests, incl. 20 parallel holds → one success), on commit `cd79dcd`.
