import { BadRequestException } from '@nestjs/common';
import { HoldBookingPipe } from '../../src/bookings/hold-booking.pipe.js';

// POST /bookings validation: the body must be {"seatId": "<uuid>"} and nothing else counts.
describe('HoldBookingPipe', () => {
  const pipe = new HoldBookingPipe();
  const SEAT_ID = '00000002-0000-4000-8000-000000001001';

  it('returns the seatId of a valid body', () => {
    expect(pipe.transform({ seatId: SEAT_ID })).toEqual({ seatId: SEAT_ID });
  });

  it('keeps only the seatId when the body has more fields', () => {
    expect(pipe.transform({ seatId: SEAT_ID, userId: 'mallory' })).toEqual({ seatId: SEAT_ID });
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', SEAT_ID],
    ['a number', 42],
    ['an empty object', {}],
    ['a missing seatId', { seat: SEAT_ID }],
    ['a seatId that is not a uuid', { seatId: 'x' }],
    ['a seatId that is a number', { seatId: 123 }],
    ['a seatId that is null', { seatId: null }],
    ['an array holding a valid uuid', { seatId: [SEAT_ID] }],
    ['an object that prints as a uuid', { seatId: { toString: () => SEAT_ID } }],
    ['a uuid with text around it', { seatId: ` ${SEAT_ID}` }],
  ])('rejects %s with 400 and says what the body must be', (_name, body) => {
    expect(() => pipe.transform(body)).toThrow(BadRequestException);
    expect(() => pipe.transform(body)).toThrow('Body must be {"seatId": "<uuid>"}');
  });
});
