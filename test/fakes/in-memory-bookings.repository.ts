import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { BookingsRepository } from '../../src/bookings/bookings.repository.js';
import type { Booking, HoldInput, HoldOutcome } from '../../src/bookings/bookings.types.js';

function isActive(booking: Booking, now: Date): boolean {
  return booking.status === 'CONFIRMED' || (booking.status === 'HELD' && booking.expiresAt > now);
}

/**
 * Test fake: the bookings repository in memory, with no database. Node runs one callback at a time and no method awaits between its check
 * and its write, so each method is atomic, as the SQL version is inside a transaction.
 */
@Injectable()
export class InMemoryBookingsRepository extends BookingsRepository {
  private readonly rows = new Map<string, Booking>();

  hold({ seatId, userId, now, expiresAt }: HoldInput): Promise<HoldOutcome> {
    for (const row of this.rows.values()) {
      if (row.seatId === seatId && row.status === 'HELD' && row.expiresAt <= now) {
        this.rows.set(row.id, { ...row, status: 'EXPIRED', updatedAt: now });
      }
    }
    const active = [...this.rows.values()].find((b) => b.seatId === seatId && isActive(b, now));
    if (active) return Promise.resolve({ kind: 'occupied', booking: { ...active } });

    const booking: Booking = {
      id: randomUUID(),
      seatId,
      userId,
      status: 'HELD',
      expiresAt,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(booking.id, booking);
    return Promise.resolve({ kind: 'created', booking: { ...booking } });
  }

  findById(id: string): Promise<Booking | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row ? { ...row } : null);
  }

  findActiveBySeatIds(seatIds: string[], now: Date): Promise<Booking[]> {
    const wanted = new Set(seatIds);
    return Promise.resolve(
      [...this.rows.values()]
        .filter((b) => wanted.has(b.seatId) && isActive(b, now))
        .map((b) => ({ ...b })),
    );
  }

  confirm(id: string, now: Date): Promise<Booking | null> {
    const row = this.rows.get(id);
    if (!row || row.status !== 'HELD' || row.expiresAt <= now) return Promise.resolve(null);
    return Promise.resolve(this.update(row, 'CONFIRMED', now));
  }

  cancel(id: string, now: Date): Promise<Booking | null> {
    const row = this.rows.get(id);
    if (!row || !isActive(row, now)) return Promise.resolve(null);
    return Promise.resolve(this.update(row, 'CANCELLED', now));
  }

  expire(id: string, now: Date): Promise<Booking | null> {
    const row = this.rows.get(id);
    if (!row || row.status !== 'HELD' || row.expiresAt > now) return Promise.resolve(null);
    return Promise.resolve(this.update(row, 'EXPIRED', now));
  }

  private update(row: Booking, status: Booking['status'], now: Date): Booking {
    const updated = { ...row, status, updatedAt: now };
    this.rows.set(row.id, updated);
    return { ...updated };
  }
}
