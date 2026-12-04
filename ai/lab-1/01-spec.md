# 01 — Spec

## Step goal
Turn my intent and answers into `docs/lab-1/spec.md` (Goal, Scenarios, Design, AC1–AC10, Non-goals) before any code. Covers the input for all Lab 1 ACs.

## My input (verbatim)

Prompt 1:
> Lab 1, branch feat/lab1. Course files: ../materials/definition-of-done/dod-with-ai.pdf, ../labs/lab-1/task.md

Prompt 2 (intent paragraph, hand-written):
> So you open an event, look at the seat map, pick a seat and hold it for a few minutes while you decide. Then you confirm the booking or cancel it. The hard thing is making sure two people never walk away with the same seat, and that is generally what service is about.
> The users are mostly people buying tickets, and they talk to the service through an HTTP API. There is no real login yet, a user is just whatever ID comes in the header.
> For Lab 1 I am not building any booking logic yet. I want a NestJS app on Fastify with Prisma that can at least answer GET /health. Next to that go the three table schema, the architecture docs with coding standards and an ADR, and git hooks. If npm run check passes, then Lab 1 is done.

## AI questions and my answers (verbatim)

### Round 1 (asked after prompt 1; answered by prompt 2)
> **A. Your input (no default, this has to come from you)**
> 0. **Intent paragraph.** The DoD only accepts a spec I format from your own words. Please write 2–3 sentences: what the service does, who uses it, and what "done" means for Lab 1. I'll save it verbatim in `ai/lab-1/01-spec.md`.
>
> **B. Stack and tooling**
> 1. **Language/framework:** TypeScript (strict) on Node 24 with NestJS. Its modules line up with your commit scopes (`events`, `bookings`, `infra`). *Alternative:* Fastify with plain TS.
> 2. **Tests:** Vitest. *Alternative:* Jest, which is NestJS's default.
> 3. **Lint/format:** ESLint (flat config with typescript-eslint) plus Prettier, and `tsc --noEmit` for type checks.
> 4. **Git hooks:** husky. pre-commit runs format check, lint and typecheck on staged files. pre-push runs the smoke test and the build. `npm run check` runs all of these together.
> 5. **CI:** none in Lab 1, listed as a non-goal. The task only asks for hooks.
>
> **C. Domain and design**
> 6. **Scenarios:** F1 create an event with a seat map. F2 list events with available seats. F3 book seats with no double booking. F4 cancel a booking.
> 7. **Entities:** Event, Seat (belongs to an event), Booking (one or more seats), Customer stored as just an email, with no auth. Booking statuses: `PENDING → CONFIRMED | CANCELLED`. Should seat holds expire after a timeout? Default: no, it's a non-goal.
> 8. **Architecture:** a modular monolith. Each module has `domain / application / infrastructure / http` layers. `domain` imports no framework code, and modules talk only through each other's public `application` API. The rules are enforced with **dependency-cruiser** in `npm run check`.
> 9. **Persistence:** PostgreSQL + Prisma shown in the ER model only. Lab 1 code uses in-memory repositories behind interfaces, and the real database comes in a later lab.
> 10. **How much code in Lab 1:** a skeleton only. Module folders, a `GET /health` endpoint, one smoke test, and the build. No booking logic yet.
>
> **D. Documents**
> 11. **Standards location:** `docs/standards/` (your CLAUDE.md layout, where the task just says `standards/`). Files: `spec-format.md`, `adr-format.md` (MADR), `definition-of-done.md` (your own DoD), `checks.md` (list of checks). I draft them from your CLAUDE.md formats and you review.
> 12. **Spec size vs. design depth:** the task wants modules, interaction, ER and data updates in `spec.md`, but the spec is limited to one page. Default: `spec.md` keeps a short design section, and the Mermaid diagrams go in `docs/ARCHITECTURE.md`, linked from the spec.
> 13. **ADRs:** 0001 stack choice, 0002 modular monolith and layer rules, 0003 hook tooling.
> 14. **Audit:** "top-3 unnecessary/wrong dependencies" goes in `docs/lab-1/audit.md`. It uses dependency-cruiser output on the module structure plus `knip` for unused or misplaced npm packages, and compares the structure against `spec.md`.

### Round 2 (asked after prompt 2)
> 1. **The three tables.** [`events`, `seats` (belongs to an event) and `bookings`, where a hold is a booking with `status = HELD` and an `expires_at`. Status moves `HELD → CONFIRMED | CANCELLED | EXPIRED`. One seat per booking. `user_id` is a plain string from the header, so there's no users table.] The rule "one active booking per seat" goes in the design as an invariant. In Lab 1 it isn't enforced, so it's a non-goal.
> 2. **Database and `/health`.** [PostgreSQL. `/health` returns `{ "status": "ok" }` without touching the database, so `npm run check` (including `prisma validate` and `prisma generate`) runs with no database. No docker-compose in Lab 1.]
> 3. **The ADR topic and your reasons.** An ADR has to be honest about the options you actually considered and why you chose this one, so I need that from you. [Topic: "NestJS on Fastify with Prisma". What did you weigh it against, and why did these win? "Familiar" or "the course suggests it" are valid reasons.] If you'd rather the ADR cover module boundaries and layering, say so.
> 4. **Two task items you didn't mention.** The task also asks for **`standards/`** (spec format, ADR format, your own DoD, checks list) and an **audit** (does the structure match the spec, plus the top-3 unnecessary or wrong dependencies). [Include both: `docs/standards/` with those four files plus `coding-standards.md`, and `docs/lab-1/audit.md`.] The task also wants an idea description in `README.md`. [Include it.]
> 5. **Tooling.** [ESLint (typescript-eslint) + Prettier, Jest (NestJS's default; Vitest needs an extra SWC plugin for decorators), husky hooks, and dependency-cruiser to enforce module boundaries.] pre-commit runs format, lint and typecheck. pre-push runs the smoke test and the build. `npm run check` runs all of them.

My answers:
> 1. default,
> 2. default
> 3. nestjs on fastify with prisma. options i considered: express (nest's default) vs fastify, plus plain fastify without nestjs, and for the db layer prisma vs typeorm, drizzle, and raw sql. i have no experience with fastify, which is an honest downside, but i have vast experience with nestjs. first, the course doesn't allow express without a justification. second, i use fastify because benchmarks report it as faster and more efficient than express inside nestjs, with lower latency. for prisma, i already use it and prefer its schema and generated types over typeorm, drizzle, or raw sql.
> 4. agree
> 5. include eslint, prettier, jest, dependencies cruiser, prefer .githooks because configuring core.hooksPath needs no extra dependency and lab 1's audit is about unneeded dependencies.

## AI result
- `docs/lab-1/spec.md` — commit `5327579` (`docs: add lab 1 spec`).
- Assumptions not stated by me, to confirm at review: header name `X-User-Id`; key fields `Event(id, name, startsAt)`, `Seat(id, eventId, label)`; empty `events`/`bookings` module shells in Lab 1 (from round 1, Q8/Q10, not answered explicitly); hold duration left configurable.

## My feedback (verbatim)
> 1. Use layered architecture, not ddd. Controller -> service -> repository.
> 2. Ac5 cant be proven on empty modules yet. Rewrite ac5 so it just checks that dependency-cruiser rules are configured and run in npm run check, and add proving the boundary rules fail on a violation -> lab 2 to non-goals.
> 3. In the booking model, replace vague "timestamps" with explicit fields (createdAt, updatedAt).
>
> make each point different commit.

| # | What was wrong (against which spec item) | Fix | Commit |
| - | ---------------------------------------- | --- | ------ |
| 1 | Design (Modules) used DDD-style `domain / application / infrastructure / http` layers instead of my intended layered architecture | Design now states controller → service → repository, Prisma only in repositories, calls only downward | `aa20434` |
| 2 | AC5 required proving rules fail on a violation, which empty Lab 1 modules cannot show | AC5 now checks that rules are configured and run in `npm run check`; violation proof moved to Lab 2 non-goals | `37cfc0d` |
| 3 | Data model: `Booking` listed vague "timestamps" | Replaced with explicit `createdAt`, `updatedAt` | `8611160` |

The other assumptions listed in "AI result" were not objected to and stay as written.
