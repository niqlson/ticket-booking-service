import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { UserRequiredGuard } from '../infra/context/user-required.guard.js';
import { BookingsService } from './bookings.service.js';
import type { Booking } from './bookings.types.js';
import { HoldBookingPipe } from './hold-booking.pipe.js';

@Controller('bookings')
@UseGuards(UserRequiredGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  async hold(
    @Body(HoldBookingPipe) body: { seatId: string },
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<Booking> {
    const { booking, created } = await this.bookings.hold(body.seatId);
    reply.status(created ? 201 : 200);
    return booking;
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string): Promise<Booking> {
    return this.bookings.get(id);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  confirm(@Param('id', ParseUUIDPipe) id: string): Promise<Booking> {
    return this.bookings.confirm(id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param('id', ParseUUIDPipe) id: string): Promise<Booking> {
    return this.bookings.cancel(id);
  }
}
