# 10 — ADRs

## Step goal
Write the three ADRs the spec asks for. Covers the ADR part of AC12.

## My input (verbatim)
> Yes, continue

The reasons in the ADRs come from my earlier answers in `01-spec.md`: answer 1 (context passing), answer 2 (PostgreSQL, with the alternatives I named) and answer 9 (row lock plus partial unique index, expired holds set to EXPIRED in the same transaction).

## AI questions and my answers (verbatim)
None.

## AI result
Commit `e6162f7` `docs`, in MADR format, numbering continued from 0002:
- `docs/adr/0003-request-context-async-local-storage.md`: own `AsyncLocalStorage` store; options `nestjs-cls`, request-scoped providers and an explicit argument.
- `docs/adr/0004-preventing-double-booking.md`: row lock plus partial unique index; options lock only, index only, SERIALIZABLE with retries.
- `docs/adr/0005-postgresql.md`: PostgreSQL; options SQLite, MySQL, MongoDB with my reasons.
- `docs/ARCHITECTURE.md`: the three links in Decisions.

`npm run check` exits 0. Not decided by me, to confirm at review:
- The numbers: 0003 context, 0004 double booking, 0005 PostgreSQL (the spec names the topics, not the numbers).
- You chose option 1 for the context and did not assess the other three in detail, so their entries say so (as ADR 0002 does) instead of giving reasons I made up. The same holds for the SERIALIZABLE and index-only options in 0004, where I wrote the drawbacks myself from how this schema works.
- The "Bad" consequences in 0004 (serialized holds per seat, `HELD` rows past `expiresAt` staying `HELD` until touched, the `prisma migrate diff` noise on the index) are my findings, not from your answers.

## My feedback (verbatim)
(none yet)
