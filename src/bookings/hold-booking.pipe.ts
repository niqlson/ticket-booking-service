import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import { UUID_PATTERN } from '../common/uuid.js';

/** Checks the body of POST /bookings: `{ "seatId": "<uuid>" }`. */
@Injectable()
export class HoldBookingPipe implements PipeTransform<unknown, { seatId: string }> {
  transform(value: unknown): { seatId: string } {
    if (
      typeof value === 'object' &&
      value !== null &&
      'seatId' in value &&
      typeof value.seatId === 'string' &&
      UUID_PATTERN.test(value.seatId)
    ) {
      return { seatId: value.seatId };
    }
    throw new BadRequestException('Body must be {"seatId": "<uuid>"}');
  }
}
