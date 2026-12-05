# ADR 0004: Preventing double booking with a row lock and a partial unique index

- Status: Accepted
- Date: 2026-12-04

## Context and problem statement

Two users must never hold or buy the same seat. A hold is a read followed by an insert (is the seat free? then insert), so two concurrent holds can both see a free seat. [ADR 0002](0002-prisma.md) left open how the invariant is enforced, and noted that a `HELD` booking whose `expiresAt` is in the future cannot be an index predicate.

## Decision drivers

- Double booking is the main failure of the service, so the guarantee should not depend on one mechanism being right.
- It must hold with many concurrent requests (20 parallel holds on one seat give one success, AC3).
- No test-only bypass in production code (AC13).

## Considered options

1. A row lock only.
2. A partial unique index only.
3. SERIALIZABLE transactions with retries.
4. A row lock together with a partial unique index.

## Decision outcome

Chosen option: **a row lock plus a partial unique index on `HELD` and `CONFIRMED` as a safety net (4)**, because the double-booking problem is serious enough to want two independent guarantees.

- **Hold** is one transaction in the repository: `SELECT ... FOR UPDATE` on the seat row, set the seat's expired `HELD` rows to `EXPIRED` in the same transaction, then return the active booking if there is one, else insert `HELD`. Holds on one seat run one after another.
- **Confirm and cancel** are one conditional `UPDATE` each, so a racing caller gets no row back and the service answers from the current state.
- **Safety net:** `bookings_active_seat_key`, a unique index on `bookings(seat_id)` where `status IN ('HELD', 'CONFIRMED')`, declared in `schema.prisma` (the `partialIndexes` preview feature of ADR 0002) and created by a committed migration. A violation (`23505`) becomes `SeatTakenError`, mapped to `409 SEAT_TAKEN`, and is not retried.
- Because expired `HELD` rows are set to `EXPIRED` before the insert, the time-dependent part of the invariant needs no time in the index predicate.

### Consequences

Good:

- Tested separately: 20 parallel holds give one `201` and 19 `409` with the index in place and with the index dropped (the lock alone), and a direct insert past an active booking is refused by the index and comes back as `SeatTakenError` (AC3, AC4, AC13).
- Deadlocks and serialization failures are retried (3 times); the lock does not need them for correctness.

Bad:

- Holds on the same seat are serialized and wait for each other's row lock. This is short, and holds on other seats are not blocked.
- Two mechanisms to understand and keep in step. A `HELD` row past `expiresAt` stays `HELD` (no background sweeper) and counts as active for the index until a hold, confirm, cancel or `GET` touches it; reads treat it as free through `expiresAt`.
- The index uses a preview feature: `prisma migrate diff` keeps proposing to drop and recreate `bookings_active_seat_key`, because Prisma compares its own predicate text with the one PostgreSQL stores. A future `prisma migrate dev` would generate that noise (recorded in the audit).
- Raw SQL (`$queryRaw` tagged templates) is needed for `FOR UPDATE` and the conditional updates; it lives only in repositories.

## Pros and cons of the options

### 1. Row lock only

- Good: correct if every writer takes the lock.
- Bad: one forgotten or changed code path and nothing else stops a double booking.

### 2. Partial unique index only

- Good: the database enforces it whatever the code does.
- Bad: expired holds would block the seat unless something expires them first, and a violation would be the normal outcome of a race instead of a rare one.

### 3. SERIALIZABLE with retries

- Good: no explicit lock.
- Bad: more aborted transactions and retries under contention on one popular seat.

### 4. Row lock plus partial unique index (chosen)

- Good: two independent guarantees; the common path is a lock wait, not an error.
- Bad: more to explain and test; preview feature.
