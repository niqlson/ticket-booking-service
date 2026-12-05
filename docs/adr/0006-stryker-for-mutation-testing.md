# ADR 0006: StrykerJS for mutation testing

- Status: Accepted
- Date: 2026-12-05

## Context and problem statement

Lab 3 asks for mutation testing: change the code in small ways and check that a test fails. The project is TypeScript on Node 24 with Jest. Which mutation tool?

## Decision drivers

- It must work with TypeScript and Jest, the stack of [ADR 0001](0001-nestjs-fastify.md) and the existing tests, without a second language or runtime.
- The author's view, not measured here: StrykerJS is the best option for TypeScript and Jest.
- Survivors must be readable by hand, since the lab asks for each one to be classified.

## Considered options

1. StrykerJS with the Jest runner
2. PIT
3. mutmut
4. cosmic-ray

## Decision outcome

Chosen option: **StrykerJS (1)**, with `@stryker-mutator/jest-runner` and, added after the first runs, `@stryker-mutator/typescript-checker`. PIT mutates Java bytecode and mutmut and cosmic-ray mutate Python, so none of them can mutate this code.

### Consequences

Good:

- It runs the existing Jest tests with no change to them (`npm run mutation`), reports survivors with file, line and replacement, and its JSON report can be read by a script.
- The TypeScript checker found something the first runs hid: 144 of the 310 mutants (46%) do not compile, so the compiler already rejects them. Without the checker, Stryker ran them and counted them as killed or survived, which skewed the score; with it they leave the score and the run takes 8 minutes instead of 24.

Bad:

- Slow and heavy: a Jest runner process grew to about 4 GB on this ESM project (measured here with `--experimental-vm-modules`), so it runs with one worker and restarts the runner every 50 mutants.
- Two defaults gave wrong results here and had to be switched off: `--findRelatedTests` ran no test for `hold-booking.pipe.ts`, which only the Nest controllers reach (first score 69.03% instead of 77.74%).
- The Prisma repositories are not mutated: their mutants can only be killed by the database tests, which would make a run far too slow. They are covered by the integration and E2E levels instead.

Revisit if: a CI pipeline gets a time budget the run does not fit, or the repositories' logic grows enough to be worth mutating.

## Pros and cons of the options

### 1. StrykerJS with the Jest runner (chosen)

- Good: made for JavaScript and TypeScript, supports Jest, has a TypeScript checker.
- Bad: slow, memory hungry on ESM, and needs care with its test selection (see above).

### 2. PIT

- Good: mature and fast on the JVM.
- Bad: Java only.

### 3. mutmut

- Good: simple, and widely used with pytest.
- Bad: Python only.

### 4. cosmic-ray

- Good: many mutation operators and parallel runs.
- Bad: Python only.
