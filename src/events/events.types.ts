export interface Event {
  id: string;
  name: string;
  startsAt: Date;
}

export interface Seat {
  id: string;
  eventId: string;
  label: string;
}
