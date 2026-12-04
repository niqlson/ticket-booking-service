# ADR 0005: PostgreSQL as the database

- Status: Accepted
- Date: 2026-12-04

## Context and problem statement

The service stores events, seats and bookings, and must never double-book a seat. Which database? [ADR 0002](0002-prisma.md) chose Prisma for access but not the database behind it.

## Decision drivers

- The strongest data integrity guarantees: transactions, row locks and partial unique indexes. Double booking is a major problem, so the chance of it should be removed completely.
- The author's expertise with PostgreSQL is far greater than with the other options.

## Considered options

1. PostgreSQL
2. SQLite
3. MySQL
4. MongoDB

## Decision outcome

Chosen option: **PostgreSQL (1)**, because it provides the strongest data integrity guarantees (transactions, row locks, partial unique indexes), which matters most for preventing double booking ([ADR 0004](0004-preventing-double-booking.md)), and because the author knows it far better than the other options.

### Consequences

Good:

- Everything ADR 0004 needs exists natively: `SELECT ... FOR UPDATE`, partial unique indexes, `timestamptz`.
- The pg adapter for Prisma works with it, and Postgres 17 runs locally from `docker-compose.yml`.

Bad:

- A database server is needed for development and for `npm run test:db`; `npm run check` does not need one.
- The Prisma pg adapter assumes UTC sessions, so every connection is started with `timezone=UTC` (see the coding standards).

## Pros and cons of the options

### 1. PostgreSQL (chosen)

- Good: transactions, row locks, partial unique indexes; known well by the author.
- Bad: a server to run.

### 2. SQLite

- Good: nothing to run.
- Bad: a single writer and no row locks.

### 3. MySQL

- Good: relational, with transactions.
- Bad: no partial unique indexes.

### 4. MongoDB

- Good: simple to start with.
- Bad: not relational, and the data here is relational (events, seats, bookings).
