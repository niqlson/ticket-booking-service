export type DomainErrorCode =
  | 'USER_REQUIRED'
  | 'NOT_OWNER'
  | 'NOT_FOUND'
  | 'SEAT_TAKEN'
  | 'INVALID_STATE'
  | 'HOLD_EXPIRED'
  | 'DB_UNAVAILABLE';

// Business failures. Services and repositories throw them; the one global exception filter
// turns them into HTTP responses, so no layer below it knows about status codes.
export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class UserRequiredError extends DomainError {
  constructor() {
    super('USER_REQUIRED', 'The X-User-Id header is required');
  }
}

export class NotOwnerError extends DomainError {
  constructor() {
    super('NOT_OWNER', 'The booking belongs to another user');
  }
}

export class NotFoundError extends DomainError {
  constructor(what: string) {
    super('NOT_FOUND', `${what} not found`);
  }
}

export class SeatTakenError extends DomainError {
  constructor() {
    super('SEAT_TAKEN', 'The seat is already held or booked');
  }
}

export class InvalidStateError extends DomainError {
  constructor(message: string) {
    super('INVALID_STATE', message);
  }
}

export class HoldExpiredError extends DomainError {
  constructor() {
    super('HOLD_EXPIRED', 'The hold has expired');
  }
}

export class DbUnavailableError extends DomainError {
  constructor(options?: ErrorOptions) {
    super('DB_UNAVAILABLE', 'The database is unavailable', options);
  }
}
