# ADR 0012: The booking rules become the library `booking-core`, with the atomic hold behind `BookingStore`

- Status: Accepted
- Date: 2026-12-07

## Context and problem statement

Lab 5 asks for the weakest module to become a library with dependency injection and a typed contract. The load test, the profile and the plans ([perf-report.md](../lab-5/perf-report.md), sections 3 to 6) point at `bookings`: the seat map read path (`BookingsService.seatMap`) is where the CPU went, and `hold` is the part with a lock and a transaction. The rules of `BookingsService` (seat map, hold, confirm, cancel, expiry) are mixed with Nest decorators, a Nest logger and the request context. Where does the library start and end, and where does it live?

## Decision drivers

- The author's answers: the library comes from the weakest module, and the atomic hold stays behind `BookingStore` (the row lock stays in the Prisma adapter).
- "The base module knows nothing about implementations" must be checkable by a tool, not by reading.
- No new infrastructure for one repository: no registry, no second repo.
- The HTTP behavior and the 100% coverage of the rules must not change.

## Considered options

1. An npm workspace in this repository, `packages/booking-core`: plain TypeScript, no NestJS and no Prisma, with ports for what it needs.
2. A folder `src/libs/booking-core` inside the app.
3. A separate repository published to a registry.

## Decision outcome

Chosen option: **1, a workspace package**, because it has a real package boundary (its own `package.json` with `exports` that expose only the index, its own `tsconfig`, a build that emits `.d.ts`) at the cost of one `workspaces` line, and because dependency-cruiser can then forbid every import that crosses it in either direction.

What is in the library:

- `BookingService`: the rules F1 to F5 over the ports, including the row and number order of the seat map (the sort that was the measured hot spot).
- The types (`Booking`, `HoldInput`, `HoldOutcome`, `Seat`, `SeatAvailability`) and the business errors (`DomainError` and its subclasses).
- The ports: `BookingStore`, `SeatCatalog`, `Clock`, `UserContext`, `BookingLogger`.

What stays in the app: the Prisma adapters, Nest wiring, controllers, the HTTP error mapping, `EventsSeatCatalog` (the `SeatCatalog` served by the events module), the request context, the clock, `DbUnavailableError` (the database is the app's failure, not a business one).

**The atomic hold is one call, `BookingStore.hold`.** The contract says what it must do (expire the seat's old holds, return the active booking or insert a new one, atomically). The library has no SQL, no transaction and no lock; the row lock `SELECT ... FOR UPDATE`, the transaction and the partial unique index stay in `PrismaBookingsRepository`. The contract suite and the `parallel-holds` and `seat-taken` database tests run on it unchanged.

Rules in `.dependency-cruiser.cjs`, each with a firing case in `test/dependency-rules.spec.ts`: `library-imports-nothing-outside` (the library imports only its own files: no `src/`, NestJS, Prisma, Node module or other package) and `library-only-by-package-name` (the app imports `booking-core`, never a path into it).

### Consequences

Good:

- The rules run in a unit test on fakes with no Nest container, and the contract of the storage is a type, `BookingStore`.
- The independence of the library is a check in `npm run check`, with a deliberately broken import shown in [audit.md](../lab-5/audit.md).
- The lock stays where the database is.

Bad:

- Two build steps: `npm run build` builds the library first. Jest and `tsc` in development read its source through a `paths` mapping, and production resolves it as a package, so the two resolutions must be kept in step (the build config clears `paths`).
- `BookingsRepository` in the app is a class that implements `BookingStore`, kept only as a Nest token; the interface lives in two places by name.
- A single consumer does not prove the contract is general: it fits this app's one adapter and one fake.
- The extraction itself does not make anything faster: the measured effect is in perf-report.md, section 8 and the extraction table.

Revisit if: a second application or service needs the rules (then a registry or its own repository is worth its cost).

## Pros and cons of the options

### 1. Workspace package (chosen)

- Good: a real `exports` boundary and a build, checkable by a tool, no new infrastructure.
- Bad: a two-step build and a `paths` mapping to maintain.

### 2. `src/libs/booking-core`

- Good: no build step, no `workspaces`.
- Bad: the boundary is a folder convention. Nothing stops a deep import except rules, and there is no public contract (`exports`, `.d.ts`) to point at.

### 3. Separate repository and registry

- Good: the strongest boundary and versioning.
- Bad: a registry, a release flow and cross-repository changes for a library with one consumer; far more than the lab needs.
