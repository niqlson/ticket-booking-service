import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { UserRequiredGuard } from '../infra/context/user-required.guard.js';
import { BookingsService } from './bookings.service.js';
import type { SeatAvailability } from './bookings.types.js';

// The seat map lives in the bookings module because availability is derived from bookings.
@Controller('events/:eventId/seats')
@UseGuards(UserRequiredGuard)
export class SeatMapController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  seatMap(@Param('eventId', ParseUUIDPipe) eventId: string): Promise<SeatAvailability[]> {
    return this.bookings.seatMap(eventId);
  }
}
