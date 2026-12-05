# ADR 0007: E2E tests on the built app as a separate process

- Status: Accepted
- Date: 2026-12-05

## Context and problem statement

Lab 3 asks for E2E tests next to unit and integration tests. The integration tests (`test/db/`) already boot the Nest app inside the test process over a real PostgreSQL. What should E2E run against?

## Decision drivers

- E2E should test what is shipped: the build, started like a user would start it, reached over a real port.
- It must add something the integration level does not already give.
- Docker is a main task of Lab 4, so pulling it into Lab 3 now felt too soon (the author's reason).

## Considered options

1. The built app (`node dist/main.js`) as a separate process on a free port
2. The app in a Docker container
3. The Nest app in the test process, reached over the network (supertest style)

## Decision outcome

Chosen option: **the built app as a separate process (1)**, because it tests the real build on a live port over HTTP, which is the point of E2E. Option 2 belongs to Lab 4. Option 3 runs in the same process as the tests, which is what the integration tests already do.

### Consequences

Good:

- A bug in the build or in the entry point (`main.ts`, the shutdown hooks, the port) shows up here. The only other test that runs the built entry point is the start-up failure test, and only for the no-database case.
- The process boundary is visible: a response's `X-Request-Id` has to appear as `processId` in the child's own log lines.
- The harness needs no Docker beyond the PostgreSQL that `npm run db:up` already starts.

Bad:

- `npm run test:e2e` builds first, and needs PostgreSQL.
- Time-based behaviour is tested in real time: the expiry test waits 2.2 s, because the clock of another process cannot be faked.
- E2E adds nothing to the coverage report, since the built process is not instrumented.
- The environment is still not the deployed one (no container, host Node and host PostgreSQL).

Revisit if: Lab 4 adds a Dockerfile. Then E2E should start the container instead (option 2) and this ADR is superseded.

## Pros and cons of the options

### 1. The built app as a separate process (chosen)

- Good: real build, real port, real process; no new tooling.
- Bad: a build step, process and port handling in the harness, real-time waits.

### 2. The app in a Docker container

- Good: closest to deployment.
- Bad: needs a Dockerfile and an image build, which is Lab 4 work; slower to start.

### 3. The Nest app in the test process

- Good: the fastest, simplest, and it can be covered and debugged directly.
- Bad: no build, no port, no process boundary: the same as the integration level, so it would add no test level.
