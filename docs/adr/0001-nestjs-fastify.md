# ADR 0001: NestJS with the Fastify adapter

- Status: Accepted
- Date: 2026-12-04

## Context and problem statement

The service needs an HTTP framework, and an HTTP server under it, to host the controller → service → repository layers. The data access choice is a separate decision: [ADR 0002](0002-prisma.md).

## Decision drivers

- The course does not accept Express without a justification.
- Fastify is reported by benchmarks as faster and more efficient than Express inside NestJS, with lower latency. Not measured in this project.
- Vast prior experience with NestJS.
- No experience with Fastify. This is a known downside, accepted.

## Considered options

1. NestJS with the Express adapter
2. NestJS with the Fastify adapter
3. Plain Fastify without NestJS

## Decision outcome

Chosen option: **NestJS with the Fastify adapter (2)**, because:

- NestJS: prior experience.
- Fastify instead of Express: the course asks for a justification of Express and the only one available is "it is NestJS's default", while Fastify is reported as faster with lower latency. Performance is the stated reason, and it is taken from published benchmarks, not from a measurement of this service.

### Consequences

Good:

- The author's NestJS experience applies in full.
- Express is avoided without needing a justification for it.

Bad:

- No Fastify experience, so friction is likely.
- The performance reason is unverified for this workload. A seat-booking API may be limited by the database, not the HTTP server.

Revisit if the Fastify adapter keeps causing friction, or if a measurement shows no latency gain.

## Pros and cons of the options

### 1. NestJS with Express

- Good: the NestJS default; the author knows NestJS.
- Bad: the course requires a justification, and the default is the only one; reported as slower than Fastify.

### 2. NestJS with Fastify (chosen)

- Good: the author knows NestJS; reported as faster with lower latency than Express; no Express justification needed.
- Bad: new to the author.

### 3. Plain Fastify

- Good: no NestJS layer on top of Fastify.
- Bad: rejected because the author knows NestJS very well and has no Fastify experience, so dropping NestJS would make everything new.
