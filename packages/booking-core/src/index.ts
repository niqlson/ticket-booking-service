// The public contract of booking-core. Nothing else of the package can be imported.
export { BookingService, type BookingServiceDeps } from './booking-service.js';
export {
  DomainError,
  HoldExpiredError,
  InvalidStateError,
  NotFoundError,
  NotOwnerError,
  SeatTakenError,
  UserRequiredError,
  type DomainErrorCode,
} from './errors.js';
export type {
  BookingLogger,
  BookingStore,
  Clock,
  LogEntry,
  SeatCatalog,
  UserContext,
} from './ports.js';
export type {
  Booking,
  BookingStatus,
  HoldInput,
  HoldOutcome,
  Seat,
  SeatAvailability,
} from './types.js';
