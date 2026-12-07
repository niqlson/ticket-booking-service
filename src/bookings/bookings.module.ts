import { Module } from '@nestjs/common';
import { BookingService } from 'booking-core';
import { EventsModule } from '../events/events.module.js';
import { ClockModule } from '../infra/clock/clock.module.js';
import { Clock } from '../infra/clock/clock.js';
import { ContextModule } from '../infra/context/context.module.js';
import { RequestContext } from '../infra/context/request-context.js';
import { PrismaModule } from '../infra/prisma/prisma.module.js';
import { HOLD_TTL_MS, holdTtlMsFromEnv } from './bookings.config.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsRepository } from './bookings.repository.js';
import { EventsSeatCatalog } from './events-seat-catalog.js';
import { NestBookingLogger } from './nest-booking-logger.js';
import { PrismaBookingsRepository } from './prisma-bookings.repository.js';
import { SeatMapController } from './seat-map.controller.js';

@Module({
  imports: [EventsModule, ContextModule, ClockModule, PrismaModule],
  controllers: [BookingsController, SeatMapController],
  providers: [
    EventsSeatCatalog,
    NestBookingLogger,
    { provide: BookingsRepository, useClass: PrismaBookingsRepository },
    { provide: HOLD_TTL_MS, useFactory: () => holdTtlMsFromEnv() },
    // The one place booking-core is wired to the app: its ports get the app's implementations.
    {
      provide: BookingService,
      inject: [
        EventsSeatCatalog,
        BookingsRepository,
        RequestContext,
        Clock,
        NestBookingLogger,
        HOLD_TTL_MS,
      ],
      useFactory: (
        catalog: EventsSeatCatalog,
        store: BookingsRepository,
        user: RequestContext,
        clock: Clock,
        logger: NestBookingLogger,
        holdTtlMs: number,
      ) => new BookingService({ catalog, store, user, clock, logger, holdTtlMs }),
    },
  ],
})
export class BookingsModule {}
