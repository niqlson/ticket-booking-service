import { Injectable } from '@nestjs/common';
import { PrismaService } from '../infra/prisma/prisma.service.js';
import { EventsRepository } from './events.repository.js';
import type { Event, Seat } from './events.types.js';

/** Labels like A1, A2, A10 sort by row, then by number. */
const byLabel = (a: Seat, b: Seat): number =>
  a.label.localeCompare(b.label, 'en', { numeric: true });

@Injectable()
export class PrismaEventsRepository extends EventsRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  list(): Promise<Event[]> {
    return this.prisma.$queryRaw<Event[]>`
      SELECT id, name, starts_at AS "startsAt" FROM events ORDER BY starts_at, name`;
  }

  async findById(id: string): Promise<Event | null> {
    const rows = await this.prisma.$queryRaw<Event[]>`
      SELECT id, name, starts_at AS "startsAt" FROM events WHERE id = ${id}::uuid`;
    return rows[0] ?? null;
  }

  async listSeats(eventId: string): Promise<Seat[]> {
    const rows = await this.prisma.$queryRaw<Seat[]>`
      SELECT id, event_id AS "eventId", label FROM seats WHERE event_id = ${eventId}::uuid`;
    return rows.sort(byLabel);
  }

  async findSeat(seatId: string): Promise<Seat | null> {
    const rows = await this.prisma.$queryRaw<Seat[]>`
      SELECT id, event_id AS "eventId", label FROM seats WHERE id = ${seatId}::uuid`;
    return rows[0] ?? null;
  }
}
