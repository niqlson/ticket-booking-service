# DEFENSE — Lab 1: Foundation and application structure

**AI use:** this lab was done with an AI assistant (AI variant of the Definition of Done). Trail: [`ai/lab-1/`](../../ai/lab-1/).

**1. What I asked the AI for.** I asked ai for a nestjs skeleton of a ticket booking service. No booking logic, just GET /health, a schema with 3 tables, docs, an adr and git hooks. The assignment is considered done when npm run check passes. Spec: [`spec.md`](spec.md).

**2. Top-3 discrepancies I found and fixed** (AI output ↔ spec):

| # | What was wrong (against which spec item) | My trail | Fix (commit) |
|---|---|---|---|
| 1 | The commit hook for ac4 checked files on disk, not the staged version of files, so bad file could still slip into a commit. | [`ai/lab-1/03-tooling.md`](../../ai/lab-1/03-tooling.md) · added AC11 | `a6cc0e6` (spec), `1581d0d` (hook) |
| 2 | Design: Modules - The design had four ddd layers that came from a question I didn't answer, and I cut them to controller -> service -> repository (three-layered architecture). | [`ai/lab-1/01-spec.md`](../../ai/lab-1/01-spec.md) · feedback point 1 | `aa20434` |
| 3 | AC7 - Adr 0001 said prisma can't do a partial unique index, but that was a mistake. It was checked with prisma validate, and it works there as a preview feature on prisma 7.10.1. | [`ai/lab-1/04-docs.md`](../../ai/lab-1/04-docs.md) | `e2d1d4f` |

**3. Key decision:** Express wasn't chosen because the course requires a justification for it, and I didn't have one. I considered plain fastify without nestjs at first. Fastify is faster in benchmarks, though the issue is that I've never used it before. On the other hand, I know both nestjs and prisma very well, so those were the primary reasons for choosing them. For the db, I also took into consideration using typeorm, drizzle, and raw sql instead of prisma. I chose prisma because I'm the most experienced with it. See [ADR 0001](../adr/0001-nestjs-fastify.md) (NestJS + Fastify) and [ADR 0002](../adr/0002-prisma.md) (Prisma).

**4. Verification:** `npm ci && npm run check` on a fresh clone with no database → exit 0 (format, lint, typecheck, dependency-cruiser, `prisma validate`, 1 test passed, build), on commit `d6c50e9`.
