import { Module } from '@nestjs/common';
import { BookingsModule } from './bookings/bookings.module.js';
import { EventsModule } from './events/events.module.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './infra/prisma/prisma.module.js';

@Module({
  imports: [PrismaModule, HealthModule, EventsModule, BookingsModule],
})
export class AppModule {}
