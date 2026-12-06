import { DomainError, type DomainErrorCode } from 'booking-core';

// The business errors live in booking-core; the app re-exports them, so every layer keeps one
// import path, and adds the one failure that is its own: the database.
export {
  DomainError,
  HoldExpiredError,
  InvalidStateError,
  NotFoundError,
  NotOwnerError,
  SeatTakenError,
  UserRequiredError,
  type DomainErrorCode,
} from 'booking-core';

export type AppErrorCode = DomainErrorCode | 'DB_UNAVAILABLE';

export class DbUnavailableError extends DomainError<'DB_UNAVAILABLE'> {
  constructor(options?: ErrorOptions) {
    super('DB_UNAVAILABLE', 'The database is unavailable', options);
  }
}
