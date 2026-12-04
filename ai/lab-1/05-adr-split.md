# 05 — Split ADR 0001, fix audit reasons, link DEFENSE.md

## Step goal
Change **AC7** (two ADRs instead of one) and bring the docs in line with it. Touches AC6 (ADR links in `ARCHITECTURE.md`), AC9 (audit reasons) and AC10 (README).

## My input (verbatim)
> Split adr 0001 into two: 0001 for nestjs with fastify adapter, and 0002 for prisma. Keep only the options and reasons that i already gave. Update ac7 in spec.md first so it lists both adr files. Update all links in readme, architecture, audit, and standards. Fix the audit reasons: effect is accepted because only prisma cli config loader uses it, never the running app, and PrismaModule is kept because lab 2 repositories will use it. Add a link to DEFENSE.md in readme.

## AI questions and my answers
None asked. Decisions the AI made, for review:
- **File names:** `0001-nestjs-fastify.md` (renamed with `git mv`, history kept) and `0002-prisma.md`.
- **Spec:** besides AC7, the Design "Stack" rationale line and the Goal ("an ADR" → "ADRs") were changed so the spec does not contradict AC7. AC7 stays ticked: it was re-verified against the new files.
- **"Only the reasons I gave":** the pros and cons that came from the AI's general knowledge were removed (for example "no module system or DI" for plain Fastify, "decorator-based entities" for TypeORM, "full control over locking" for raw SQL). Where I gave no reason for the good side of a rejected option, the ADR says "not assessed in detail". Kept, because they came from my feedback or from checks in this project: the `partialIndexes` preview feature, the Prisma CLI in production and its `effect` advisories, the no-database `prisma validate`. Kept from the previous version, and not from my words: the sentence that an index predicate cannot cover the time-dependent `HELD` part (PostgreSQL needs immutable predicates). Please confirm or strike it.
- **Standards:** no file in `docs/standards/` linked the ADR, so none changed. `adr-format.md` says an accepted ADR is never rewritten; this split rewrites ADR 0001 (not yet merged), on my instruction.
- **DEFENSE.md:** not touched, it is the author's. Its link `../adr/0001-nestjs-fastify-prisma.md` is now broken and needs the author's edit.

## AI result
- `df2fb38` `docs: split AC7 into two ADRs, framework and data access` (spec first)
- `ec5c86e` `docs(adr): split ADR 0001 into NestJS-on-Fastify and Prisma` (two ADRs, README and ARCHITECTURE links)
- `bcac240` `docs: correct the reasons for the audit decisions on effect and PrismaModule`
- `1021efc` `docs: link DEFENSE.md from README`

Verification (output seen): every commit passed the pre-commit hook; all relative Markdown links in README, ARCHITECTURE, audit, both ADRs and DEFENSE.md resolve, except the one in DEFENSE.md named above.

## My feedback (verbatim)
_Pending review._
