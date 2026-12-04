import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module.js';
import { ClockModule } from '../infra/clock/clock.module.js';
import { ContextModule } from '../infra/context/context.module.js';
import { PrismaModule } from '../infra/prisma/prisma.module.js';
import { HOLD_TTL_MS, holdTtlMsFromEnv } from './bookings.config.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsRepository } from './bookings.repository.js';
import { BookingsService } from './bookings.service.js';
import { PrismaBookingsRepository } from './prisma-bookings.repository.js';
import { SeatMapController } from './seat-map.controller.js';

@Module({
  imports: [EventsModule, ContextModule, ClockModule, PrismaModule],
  controllers: [BookingsController, SeatMapController],
  providers: [
    BookingsService,
    { provide: BookingsRepository, useClass: PrismaBookingsRepository },
    { provide: HOLD_TTL_MS, useFactory: () => holdTtlMsFromEnv() },
  ],
})
export class BookingsModule {}
