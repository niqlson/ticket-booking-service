import { Injectable } from '@nestjs/common';
import { SeatTakenError } from '../common/errors/domain.errors.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../infra/prisma/prisma.service.js';
import { BookingsRepository } from './bookings.repository.js';
import type { Booking, HoldInput, HoldOutcome } from './bookings.types.js';

// Column list that gives rows the shape of `Booking`.
const COLUMNS = Prisma.sql`id, seat_id AS "seatId", user_id AS "userId", status,
  expires_at AS "expiresAt", created_at AS "createdAt", updated_at AS "updatedAt"`;

/** Something that can run a query: the client itself or a transaction. */
type Queryable = Pick<Prisma.TransactionClient, '$queryRaw'>;

// 23505 is PostgreSQL's unique_violation. For a raw query the Prisma pg adapter reports it as
// P2010 and keeps the database code in `meta.driverAdapterError.cause.originalCode`.
interface AdapterMeta {
  driverAdapterError?: { cause?: { originalCode?: unknown } };
}

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const databaseCode = (error.meta as AdapterMeta | undefined)?.driverAdapterError?.cause
    ?.originalCode;
  return error.code === 'P2002' || (error.code === 'P2010' && databaseCode === '23505');
}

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

  hold(input: HoldInput): Promise<HoldOutcome> {
    const { seatId, now } = input;
    return this.prisma.$transaction(async (tx): Promise<HoldOutcome> => {
      await tx.$queryRaw`SELECT id FROM seats WHERE id = ${seatId}::uuid FOR UPDATE`;
      await tx.$executeRaw`
        UPDATE bookings SET status = 'EXPIRED', updated_at = ${now}
        WHERE seat_id = ${seatId}::uuid AND status = 'HELD' AND expires_at <= ${now}`;
      const [active] = await tx.$queryRaw<Booking[]>`
        SELECT ${COLUMNS} FROM bookings
        WHERE seat_id = ${seatId}::uuid
          AND (status = 'CONFIRMED' OR (status = 'HELD' AND expires_at > ${now}))
        LIMIT 1`;
      if (active) return { kind: 'occupied', booking: active };
      return { kind: 'created', booking: await this.insertHeld(input, tx) };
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
