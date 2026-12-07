export type DomainErrorCode =
  'USER_REQUIRED' | 'NOT_OWNER' | 'NOT_FOUND' | 'SEAT_TAKEN' | 'INVALID_STATE' | 'HOLD_EXPIRED';

/**
 * Business failures. The rules and the ports throw them; whoever hosts the library turns them
 * into responses. `Code` lets the host add codes of its own (the app adds `DB_UNAVAILABLE`).
 */
export class DomainError<Code extends string = DomainErrorCode> extends Error {
  constructor(
    readonly code: Code,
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
