# ADR 0013: `booking-core` gets its ports by constructor injection, wired in one Nest `useFactory`

- Status: Accepted
- Date: 2026-12-07

## Context and problem statement

[ADR 0012](0012-booking-core-library-boundary.md) puts the booking rules in a library that must not know Nest or Prisma. The rules still need a store, a seat catalog, a clock, the caller's id and a logger. How do they get them?

## Decision drivers

- The library must not import `@nestjs/*`, so it cannot use Nest's `@Injectable()` or `@Inject()`.
- A test must build the rules with fakes in one line, with no container.
- One place in the app should show how the library is connected.

## Considered options

1. Plain constructor injection: `new BookingService({ catalog, store, user, clock, logger, holdTtlMs })`, and the app builds it in a Nest `useFactory` provider.
2. The library ships a Nest dynamic module (`BookingCoreModule.forRoot({ store })`).
3. A DI container inside the library (for example tsyringe) with its own tokens.

## Decision outcome

Chosen option: **1**, because it needs nothing from the library but a constructor, so the library keeps zero dependencies, and the unit tests construct the service directly with in-memory fakes. The wiring is the `BookingService` provider in `src/bookings/bookings.module.ts`: it injects the app's implementations (`EventsSeatCatalog`, `BookingsRepository`, `RequestContext`, `Clock`, `NestBookingLogger`, the hold time) and calls the constructor. The dependencies are one object, so a sixth port or an option does not reorder positional arguments.

### Consequences

Good:

- The library has no runtime dependency at all; its tests run on fakes and the rules reach 100% coverage and a passing mutation score without Nest.
- All the coupling to Nest sits in the module file and two small adapters (`EventsSeatCatalog`, `NestBookingLogger`).

Bad:

- The `useFactory` lists the injected classes and the factory parameters twice, in the same order; a mismatch is caught by the type checker for the types but not for the order of two ports of the same shape. The HTTP and database tests cover it.
- `BookingService` is not an `@Injectable()` class: Nest cannot resolve it by itself, and a new port needs a change in the factory.
- The logger is a port, not Nest's `Logger`: a log entry is an object `{ msg, ...fields }`, which is what Nest's logger gets from the adapter, so the output is unchanged.

Revisit if: the library grows several services that share the same ports, when a small composition function in the library could build them all.

## Pros and cons of the options

### 1. Constructor injection and `useFactory` (chosen)

- Good: no dependency, trivial to test, one visible wiring place.
- Bad: manual factory; order of the lists must match.

### 2. Nest dynamic module in the library

- Good: less wiring in the app (`forRoot({ store })`).
- Bad: the library would import `@nestjs/common`, which defeats ADR 0012 and the `library-imports-nothing-outside` rule.

### 3. A container inside the library

- Good: wiring by tokens, no manual factory.
- Bad: a dependency and a second DI system next to Nest's, for six constructor arguments.
