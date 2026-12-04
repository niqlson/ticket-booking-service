import { Clock } from '../../src/infra/clock/clock.js';

/** A clock the test moves by hand. */
export class FakeClock extends Clock {
  private current = new Date('2027-01-01T10:00:00.000Z');

  now(): Date {
    return new Date(this.current);
  }

  advanceSeconds(seconds: number): void {
    this.current = new Date(this.current.getTime() + seconds * 1000);
  }
}
