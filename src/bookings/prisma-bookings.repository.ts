import { Injectable } from '@nestjs/common';
import { SeatTakenError } from '../common/errors/domain.errors.js';
import { Prisma } from '../generated/prisma/client.js';
import { isUniqueViolation } from '../infra/prisma/db-errors.js';
import { PrismaService } from '../infra/prisma/prisma.service.js';
import { BookingsRepository } from './bookings.repository.js';
import type { Booking, HoldInput, HoldOutcome } from './bookings.types.js';

// Column list that gives rows the shape of `Booking`.
const COLUMNS = Prisma.sql`id, seat_id AS "seatId", user_id AS "userId", status,
  expires_at AS "expiresAt", created_at AS "createdAt", updated_at AS "updatedAt"`;

/** Something that can run a query: the client itself or a transaction. */
type Queryable = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * PostgreSQL storage for bookings. The seat row is locked while a hold runs, so holds on one seat
 * run one after another; the partial unique index `bookings_active_seat_key` is the safety net.
 * Confirm, cancel and expire are one conditional UPDATE each, so a racing caller gets null.
 */
@Injectable()
export class PrismaBookingsRepository extends BookingsRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /**
   * One call of the SQL function `hold_seat` (prisma/migrations/20261207120000_hold_seat_function):
   * lock the seat row, expire its old HELD rows, return the active booking or insert a HELD one.
   * It is one round trip; as a client-side transaction it was six, and at low load each one costs
   * about a millisecond (docs/lab-5/perf-report.md, section 7).
   */
  hold({ seatId, userId, now, expiresAt }: HoldInput): Promise<HoldOutcome> {
    return this.prisma.retrying(async (): Promise<HoldOutcome> => {
      try {
        const [row] = await this.prisma.$queryRaw<[Booking & { kind: HoldOutcome['kind'] }]>`
          SELECT kind, id, seat_id AS "seatId", user_id AS "userId", status,
            expires_at AS "expiresAt", created_at AS "createdAt", updated_at AS "updatedAt"
          FROM hold_seat(${seatId}::uuid, ${userId}, ${now}, ${expiresAt})`;
        const { kind, ...booking } = row;
        return { kind, booking };
      } catch (error) {
        if (isUniqueViolation(error)) throw new SeatTakenError();
        throw error;
      }
    });
  }

  /**
   * Inserts a HELD booking. If the seat already has an active one, the partial unique index
   * rejects it and this throws SeatTakenError, whether or not the caller holds the seat lock.
   */
  async insertHeld(
    { seatId, userId, now, expiresAt }: HoldInput,
    db: Queryable = this.prisma,
  ): Promise<Booking> {
    try {
      const [booking] = await db.$queryRaw<Booking[]>`
        INSERT INTO bookings (id, seat_id, user_id, status, expires_at, created_at, updated_at)
        VALUES (gen_random_uuid(), ${seatId}::uuid, ${userId}, 'HELD', ${expiresAt}, ${now}, ${now})
        RETURNING ${COLUMNS}`;
      return booking;
    } catch (error) {
      if (isUniqueViolation(error)) throw new SeatTakenError();
      throw error;
    }
  }

  async findById(id: string): Promise<Booking | null> {
    const [booking] = await this.prisma.$queryRaw<Booking[]>`
      SELECT ${COLUMNS} FROM bookings WHERE id = ${id}::uuid`;
    return booking ?? null;
  }

  findActiveBySeatIds(seatIds: string[], now: Date): Promise<Booking[]> {
    return this.prisma.$queryRaw<Booking[]>`
      SELECT ${COLUMNS} FROM bookings
      WHERE seat_id = ANY(${seatIds}::uuid[])
        AND (status = 'CONFIRMED' OR (status = 'HELD' AND expires_at > ${now}))`;
  }

  async confirm(id: string, now: Date): Promise<Booking | null> {
    const [booking] = await this.prisma.$queryRaw<Booking[]>`
      UPDATE bookings SET status = 'CONFIRMED', updated_at = ${now}
      WHERE id = ${id}::uuid AND status = 'HELD' AND expires_at > ${now}
      RETURNING ${COLUMNS}`;
    return booking ?? null;
  }

  async cancel(id: string, now: Date): Promise<Booking | null> {
    const [booking] = await this.prisma.$queryRaw<Booking[]>`
      UPDATE bookings SET status = 'CANCELLED', updated_at = ${now}
      WHERE id = ${id}::uuid
        AND (status = 'CONFIRMED' OR (status = 'HELD' AND expires_at > ${now}))
      RETURNING ${COLUMNS}`;
    return booking ?? null;
  }

  async expire(id: string, now: Date): Promise<Booking | null> {
    const [booking] = await this.prisma.$queryRaw<Booking[]>`
      UPDATE bookings SET status = 'EXPIRED', updated_at = ${now}
      WHERE id = ${id}::uuid AND status = 'HELD' AND expires_at <= ${now}
      RETURNING ${COLUMNS}`;
    return booking ?? null;
  }
}
