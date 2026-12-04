# 04 — README, architecture, ADR, standards, audit

## Step goal
Write the documentation deliverables from `docs/lab-1/spec.md`. Covers **AC6** (`docs/ARCHITECTURE.md`), **AC7** (ADR 0001), **AC8** (`docs/standards/`), **AC9** (`docs/lab-1/audit.md`) and **AC10** (`README.md`, clean repository).

## My input (verbatim)
> Yes, continue

(Answering the closing question of step 03: "Should I continue with README.md, docs/ARCHITECTURE.md and the ADR?". The ADR content comes from my reasons in `01-spec.md`, round 2, answer 3.)

## AI questions and my answers
None asked. Decisions the AI made, for review:
- **Module dependency direction:** `bookings` → `events`, never back. Seat availability is derived from bookings, so the seat-map read (F1) lives in `bookings`. This keeps the module graph acyclic under the `no-circular` rule. It is an architecture decision I made to get a coherent document; please confirm or change it.
- **State updates (F2, F5):** the mechanism that keeps the invariant atomic (F2) and moves rows to `EXPIRED` (F5) is explicitly left to the booking lab.
- **ADR 0001:** drivers and the reasons for rejecting TypeORM, Drizzle and raw SQL are only what I stated. The pros and cons of the other options, and the statement that Prisma's schema cannot express a partial unique index, are the AI's general knowledge and should be checked. ~~The statement that Prisma's schema cannot express a partial unique index~~ was **wrong** (see feedback 1). The Fastify performance claim is recorded as "reported by benchmarks, not measured here".
- **Standards:** derived from `CLAUDE.md` and the decisions logged in `01`–`03`; no new rules beyond them, except "a new test is run once against broken code" and "never use `--no-verify`".
- **Audit:** `knip` was not run (`npx` of an uninstalled package was refused); declared vs imported packages were compared with dependency-cruiser JSON instead. Finding 3 is a flaw in a rule the AI wrote in step 03.
- **README** does not link `docs/lab-1/DEFENSE.md`: it is yours and does not exist yet.

## AI result
Commits, in order, each passing `npm run check`:
- `9166d9d` `docs: add Lab 1 engineering standards` (`docs/standards/*`, 5 files)
- `c2e1c69` `docs: add Lab 1 structure and dependency audit` (`docs/lab-1/audit.md`)
- `98b88f8` `docs(adr): add ADR 0001 NestJS on Fastify with Prisma`
- `3ac30e4` `docs: add architecture overview with Mermaid diagrams`
- `62fb1fd` `docs: describe the idea and how to run in README`

Verification (output seen, on the final HEAD):
- **AC1:** fresh clone, `npm ci`, `env -u DATABASE_URL npm run check` exits 0; `git config core.hooksPath` prints `.githooks`.
- **AC3:** `grep -c '^model '` gives 3 (`Event`, `Seat`, `Booking`) plus the `BookingStatus` enum; `prisma validate` passes.
- **AC6:** all sections present; a script comparing the scalar fields of each Prisma model with the ER block found no missing and no extra fields. The three Mermaid diagrams were rendered (mermaid 11.4.1 in the browser pane): no syntax errors, no crossing arrows in the flowchart, planned boxes dashed.
- **AC7:** the ADR lists exactly the options 1–7 from AC7, each with pros and cons.
- **AC8:** the five files exist.
- **AC9:** `audit.md` compares the structure with the spec and lists three findings with commands and numbers.
- **AC10:** README run steps were followed (`npm run build`, `npm start`, `curl /health` returned `{"status":"ok"}`); `git ls-files` lists no `node_modules/`, `dist/`, `.env` or generated code; all 15 relative links in the Markdown files resolve.
- The acceptance criteria were not ticked at this point; the documents waited for review. Ticked later, see "AC ticks" below.

## My feedback (verbatim)
> Bookings → events looks fine, keep it. Prisma 7.10.1 supports partial indexes as preview feature,fix the ADR accordingly. Effect vulnerability risk is fine for now. Leave unused PrismaModule. Fix the Prisma rule in dependency-cruiser now. module files should only import PrismaModule, not Prisma directly.

| # | What was wrong (against which spec item) | Fix (input first, then output) | Commit |
| - | ---------------------------------------- | ------------------------------ | ------ |
| 1 | ADR 0001 (AC7) said Prisma's schema cannot express a partial unique index. Wrong: in 7.10.1 it is the `partialIndexes` preview feature. Checked with `prisma validate` on a scratch schema: rejected without the flag ("Partial indexes are a preview feature"), accepted with it. | ADR consequences and the Prisma option's cons corrected; added that an index predicate cannot cover the time-dependent `HELD` part, and a revisit trigger for the preview feature. The decision itself is unchanged. | `e2d1d4f` |
| 2 | The "Prisma only in repositories" rule (AC5, Design) exempted every `*.module.ts`, so a module file could import the generated client unnoticed (audit finding 3). | Input first: Design now says module files reach Prisma only through `PrismaModule` (`069f750`). Then rule `module-files-prisma-via-prisma-module`: generated client, `@prisma/*` packages and `PrismaService` are reported for module files, `PrismaModule` is allowed (`ecb21cf`). `ARCHITECTURE.md` principles and `coding-standards.md` updated (`bdf4f10`). | `069f750`, `ecb21cf`, `bdf4f10` |
| 3 | Found by the AI while verifying 2, not in my feedback: `repository-not-upward` flagged a repository importing `PrismaService` (the file ends in `.service.ts`), so the first real repository would have failed `npm run check`. | `infra/` excluded from that rule; repository → own service and → controller still fail. | `0bfbced` |

Decisions recorded in the audit (`94385e8`): `bookings` → `events` kept as designed; the `effect` vulnerability risk accepted for now; the unused `PrismaModule` left in `AppModule`.

Verification of 2 and 3 (temporary probe files, deleted, nothing committed): module file → generated client, → `@prisma/adapter-pg`, → `PrismaService` each produce a `module-files-prisma-via-prisma-module` error; module file → `PrismaModule` and repository → `PrismaService` pass; service → generated client and repository → service or controller still fail. `npm run check` exits 0 on the real code. As before, this is a sanity check; proving the rules fail on violations is a Lab 2 non-goal.

## AC ticks
My input: "Yes, tick them", answering "Do you want me to tick AC1–AC11 now, with the verification already logged?". Ticked in `c96b813` after a fresh `git clone` of `282089f` (the final state), `npm ci` and the checks below; the outputs were read, not assumed.

| AC | Verified by |
| -- | ----------- |
| AC1 | `env -u DATABASE_URL npm run check` exits 0 in the fresh clone |
| AC2 | smoke test passes inside `check`; `curl /health` returned `{"status":"ok"}` against the built app (step 04 README run) |
| AC3 | `grep -c '^model ' prisma/schema.prisma` gives 3; `prisma validate` passes inside `check` |
| AC4 | `git config core.hooksPath` prints `.githooks` after `npm ci`; in the clone a staged lint error is rejected by a real `git commit` (exit 1); `.githooks/pre-push` blocked on a failing test and passed on clean code (step 03, hook unchanged since) |
| AC5 | `.dependency-cruiser.cjs` holds the layer and module rules; `depcruise` runs inside `check` and reports no violations |
| AC6 | all seven sections present, F0–F5 rows present, ER block matches the Prisma models field by field (script); diagrams rendered in step 04 |
| AC7 | ADR 0001 lists exactly options 1–7 with pros and cons; corrected in `e2d1d4f` |
| AC8 | five files in `docs/standards/` |
| AC9 | `docs/lab-1/audit.md` with the structure comparison and three findings, decisions recorded in `94385e8` |
| AC10 | README run steps worked; `git ls-files` shows no `node_modules/`, `dist/`, `.env` or generated code |
| AC11 | in the clone: a clean staged file with an unformatted disk copy is accepted by `.githooks/pre-commit` (exit 0), a staged lint error with a fixed disk copy is rejected (step 03) |

Not part of the ticks: `DEFENSE.md` is yours to write.
