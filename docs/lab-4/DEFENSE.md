# DEFENSE — Lab 4: CI/CD and deployment

**AI use:** this lab was done with an AI assistant (AI variant of the Definition of Done). Trail: [`ai/lab-4/`](../../ai/lab-4/).

**1. What I asked the AI for.** In this lab, the full ci/cd workflow should be implemented, starting from checks on CI: formatting, lint, types, build, all tests, and conventional commits, and finishing with the CD workflow too, so the app is deployed automatically when a merge to main happens. Moreover, merging into main should be impossible without green CI. Spec: [`spec.md`](spec.md).

**2. Top-3 discrepancies I found and fixed** (AI output ↔ spec):

| # | What was wrong (against which spec item) | My trail | Fix (commit) |
|---|---|---|---|
| 1 | AC13 — In the docs, it was said to use /ready as the health check for Render. The problem is that it causes a restart loop when the database is down, so I had the docs updated so that the /health endpoint must be used instead. | [`ai/lab-4/08-health-check-path.md`](../../ai/lab-4/08-health-check-path.md) · feedback | `77ab392` (spec), `f35ffd8` (ADR 0011), `29b6d38` |
| 2 | AC4 — In the check job, each check step depended on the result of the others, so the run stopped at the first failure and didn't show every check that failed. I had each check step run independently, so the audit run showed every failing check. | [`ai/lab-4/10-independent-check-steps.md`](../../ai/lab-4/10-independent-check-steps.md) · feedback | `caa0e0c` (spec), `a0ba66f` |
| 3 | AC10 — AC10 didn't work as it was written, because the evidence only exists after the merge that brings audit.md to main. I had AC10 changed so the evidence is the second PR's merge deploy, and I linked it in a comment on that PR. | [`ai/lab-4/12-deploy-evidence.md`](../../ai/lab-4/12-deploy-evidence.md) · feedback | `6d1e66a` |

**3. Key decision:** I am choosing Render because I have used it before, so I am quite familiar with it. It also doesn't require a card to start, and the free tier is generous. I also considered Fly.io, but it requires a card. My own VM would give me too much extra work that is not required for this lab. See [ADR 0009](../adr/0009-render-and-neon-for-staging.md).

**4. Verification:** CI on PR #4 green on all four jobs; the audit PR [#5](https://github.com/niqlson/ticket-booking-service/pull/5) red on `check` (format, lint, test in one [run](https://github.com/niqlson/ticket-booking-service/actions/runs/47562427863)), `db-tests` and `commitlint`, merge blocked by the ruleset; the merge of PR #4 deployed to staging ([deploy job](https://github.com/niqlson/ticket-booking-service/actions/runs/47564533120/job/145819945146)), and `GET https://ticket-booking-service-42by.onrender.com/version` returns the merged commit `c5fd612`. Details: [`audit.md`](audit.md). The blue-green switch (AC10) is shown by the deploy of this PR's merge, linked in a comment on the PR.