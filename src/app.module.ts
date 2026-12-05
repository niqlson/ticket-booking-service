import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { EventsModule } from './events/events.module.js';
import { HealthModule } from './health/health.module.js';
import { ContextModule } from './infra/context/context.module.js';
import { LoggingModule } from './infra/logging/logging.module.js';
import { PrismaModule } from './infra/prisma/prisma.module.js';

@Module({
  imports: [ContextModule, LoggingModule, PrismaModule, HealthModule, EventsModule, BookingsModule],
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
export class AppModule {}
