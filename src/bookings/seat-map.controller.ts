import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { BookingService } from 'booking-core';
import { UserRequiredGuard } from '../infra/context/user-required.guard.js';
import type { SeatAvailability } from './bookings.types.js';

// The seat map lives in the bookings module because availability is derived from bookings.
@Controller('events/:eventId/seats')
@UseGuards(UserRequiredGuard)
export class SeatMapController {
  constructor(private readonly bookings: BookingService) {}

  @Get()
  seatMap(@Param('eventId', ParseUUIDPipe) eventId: string): Promise<SeatAvailability[]> {
    return this.bookings.seatMap(eventId);
  }
}
