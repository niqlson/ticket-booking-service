# ADR 0003: Passing the request context with AsyncLocalStorage

- Status: Accepted
- Date: 2026-12-04

## Context and problem statement

Every log line of a request must carry that request's business-process id (`processId`), and services need the caller's `X-User-Id`. Passing both as parameters through controller, service and repository would touch every signature. Resources such as `PrismaService` are not part of this: they stay ordinary Nest providers.

## Decision drivers

- The lab task describes this approach.
- No new dependency.
- Concurrent requests must never see each other's `processId` (AC6).

## Considered options

1. A small `AsyncLocalStorage` store of our own, set by a Fastify `onRequest` hook.
2. `nestjs-cls`, which wraps `AsyncLocalStorage` as a Nest module.
3. Nest request-scoped providers.
4. An explicit context argument on every call.

## Decision outcome

Chosen option: **a store of our own, set by the `onRequest` hook (1)**, because the task describes it and it adds no dependency.

`infra/context` holds `RequestContext` (`processId`, `userId`) and the hook `registerRequestContext`. The `processId` is a valid `X-Request-Id` from the request, or a generated UUID; it is returned in the `X-Request-Id` response header and in every error body. The pino mixin reads the same store, so every log line gets `processId` and `userId` without a caller passing them.

### Consequences

Good:

- No ids in any signature. Services, repositories and the exception filter read the context when they need it.
- About 30 lines, no new package. Tests cover concurrent requests (each line carries its own `processId`, on in-memory repositories and on PostgreSQL).

Bad:

- The context is implicit: a function that needs it can be called outside a request (start-up, tests) and finds none. Lines written then have no `processId` (the start-up `SELECT now()` is one).
- It depends on the async context surviving `await` chains. This holds for Fastify hooks, Nest and Prisma's pg adapter as tested (every `db query` line has its `processId`), but a library that moves work to its own queue could lose it.
- The hook must run before the logging hooks; `configureApp` registers them in that order.

## Pros and cons of the options

### 1. Own `AsyncLocalStorage` store (chosen)

- Good: described by the task; no new dependency; small and readable.
- Bad: lifecycle (hook order, missing context outside a request) is ours to maintain.

### 2. `nestjs-cls`

- Good: wraps the same mechanism with Nest integration.
- Bad: one new dependency for about 30 lines of code.

### 3. Nest request-scoped providers

- Good: not assessed in detail by the author.
- Bad: the request scope spreads to every class that injects such a provider, so they are all created per request.

### 4. Explicit context argument

- Good: no hidden state.
- Bad: not chosen by the author; every layer and every logger call would carry the argument.
