import { Injectable, Logger } from '@nestjs/common';
import type { BookingLogger, LogEntry } from 'booking-core';

/** booking-core's logger port over Nest's Logger, so the entries keep their context and format. */
@Injectable()
export class NestBookingLogger implements BookingLogger {
  private readonly logger = new Logger('BookingService');

  log(entry: LogEntry): void {
    this.logger.log(entry);
  }
}
