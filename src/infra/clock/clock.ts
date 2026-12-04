import { Injectable } from '@nestjs/common';

/** The current time, behind a class so tests can move it (hold expiry). */
export abstract class Clock {
  abstract now(): Date;
}

@Injectable()
export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}
