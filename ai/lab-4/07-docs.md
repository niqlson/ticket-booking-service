# 07 — ADRs and docs

## Step goal
Record the three decisions and document CI, the merge policy and staging. Covers AC11 and AC12.

## My input (verbatim)
None beyond the spec (answer 12 in [01-spec.md](01-spec.md)).

## AI questions and my answers (verbatim)
None.

## AI result
- ADRs:
  - [0008](../../docs/adr/0008-github-actions-and-commitlint.md) lists one option only. You accepted the defaults without comparing other CI tools, and the ADR says so instead of inventing alternatives.
  - [0009](../../docs/adr/0009-render-and-neon-for-staging.md): Render, Fly.io and an own VM, with your reasons. Neon against Render and Fly Postgres. Records what Render's docs do and do not say about the free tier.
  - [0010](../../docs/adr/0010-migrations-at-container-start.md): the start entry point against Render's pre-deploy command (paid only), migrations from the runner (forbidden) and indexes as Prisma migrations (blocking start). Downsides include expand/contract being only a convention and Prisma drift for `prisma/indexes/`.
- `checks.md` gets a CI section (jobs table), the merge policy (the exact UI settings) and staging (Neon, GHCR, Render, the GitHub secret and variable, seeding once). The "no CI pipeline yet" line is removed.
- `ARCHITECTURE.md`: overview line, a Deployment section (flow and start-sequence Mermaid diagrams), and links to ADRs 0006–0010 (0006 and 0007 were missing).
- `README.md`: Lab 4 status, a staging URL placeholder until the service exists, and the docs list.
- Commits `a323b3a` (ADRs), `97b3bea` (docs).

## My feedback (verbatim)
