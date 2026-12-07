// k6 scenarios of Lab 5 (docs/lab-5/spec.md). One scenario per run, chosen by SCENARIO=L1|L2|L3.
// `npm run load` starts the app and runs this file in the grafana/k6 image; do not call it by hand.
import http from 'k6/http';
import { check } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3100';
const SCENARIO = __ENV.SCENARIO || 'L1';
const DURATION = __ENV.DURATION || '30s';
const RATES = { L1: 150, L2: 60, L3: 80 };
const RATE = Number(__ENV.RATE || RATES[SCENARIO]);
// L1 mix as relative weights: seat map, event list, hold, hold-then-settle (default 70/15/10/5).
const MIX = (__ENV.L1_MIX || '70,15,10,5').split(',').map(Number);
const MIX_TOTAL = MIX.reduce((a, b) => a + b, 0);

// Every user id starts with "load-": the runner deletes those bookings between runs.
const USER_PREFIX = 'load-';

export const options = {
  scenarios: {
    [SCENARIO]: {
      executor: 'constant-arrival-rate',
      exec: SCENARIO.toLowerCase(),
      rate: RATE,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: 50,
      maxVUs: 500,
    },
  },
  // Guards, in ms, sized from docs/lab-5/perf-report.md: the seat map limits sit between the
  // baseline (p95 17, p99 22-23) and the fixed code (p95 5.5, p99 8.7), so going back to the
  // slow sort fails the run; the others are two to three times the worst measured p99. A threshold on a
  // tagged sub-metric is also what puts its percentiles into the summary. `dropped_iterations`
  // allows 0.3% of an L3 run: a few stalls on a shared machine, not a queue.
  thresholds: {
    http_req_failed: ['rate<0.01'],
    dropped_iterations: ['count<50'],
    'http_req_duration{name:seat_map}': ['p(95)<10', 'p(99)<15'],
    'http_req_duration{name:events}': ['p(99)<25'],
    'http_req_duration{name:hold}': ['p(99)<60'],
    'http_req_duration{name:confirm}': ['p(99)<25'],
    'http_req_duration{name:cancel}': ['p(99)<25'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const get = (path, name, userId) =>
  http.get(`${BASE_URL}${path}`, {
    headers: { 'x-user-id': userId },
    tags: { name },
    responseCallback: http.expectedStatuses(200),
  });

// A hold may lose to another user (409): that is a normal answer, not an error.
const post = (path, name, userId, body) =>
  http.post(`${BASE_URL}${path}`, body === undefined ? null : JSON.stringify(body), {
    headers:
      body === undefined
        ? { 'x-user-id': userId }
        : { 'x-user-id': userId, 'content-type': 'application/json' },
    tags: { name },
    responseCallback: http.expectedStatuses(200, 201, 409),
  });

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const user = () => `${USER_PREFIX}u${__VU}`;

// Runs once before the scenario: the events, and the free seats of the three first ones.
export function setup() {
  const events = get('/events', 'setup', `${USER_PREFIX}setup`).json();
  if (!Array.isArray(events) || events.length < 3)
    throw new Error('the perf database is not seeded');
  const seats = {};
  for (const event of events.slice(0, 3)) {
    const map = get(`/events/${event.id}/seats`, 'setup', `${USER_PREFIX}setup`).json();
    seats[event.id] = map.filter((s) => s.available).map((s) => s.id);
  }
  return { eventIds: events.map((e) => e.id), seats };
}

function holdAndSettle(seatId, confirm) {
  const hold = post('/bookings', 'hold', user(), { seatId });
  if (hold.status === 201) {
    const id = hold.json().id;
    post(
      `/bookings/${id}/${confirm ? 'confirm' : 'cancel'}`,
      confirm ? 'confirm' : 'cancel',
      user(),
    );
  }
}

// L1: a browse-heavy mix. 70% seat map, 15% event list, 10% hold, 5% hold then confirm or cancel.
export function l1(data) {
  const dice = Math.random();
  const at = (i) => MIX.slice(0, i + 1).reduce((a, b) => a + b, 0) / MIX_TOTAL;
  if (dice < at(0)) {
    const res = get(`/events/${pick(data.eventIds)}/seats`, 'seat_map', user());
    check(res, { 'seat map is 200': (r) => r.status === 200 });
  } else if (dice < at(1)) {
    get('/events', 'events', user());
  } else if (dice < at(2)) {
    const eventId = pick(Object.keys(data.seats));
    post('/bookings', 'hold', user(), { seatId: pick(data.seats[eventId]) });
  } else {
    const eventId = pick(Object.keys(data.seats));
    holdAndSettle(pick(data.seats[eventId]), Math.random() < 0.5);
  }
}

// L2: a sale. Many users hold random seats of one big event; 60% give the seat back at once.
export function l2(data) {
  const seats = data.seats[Object.keys(data.seats)[0]];
  const hold = post('/bookings', 'hold', user(), { seatId: pick(seats) });
  if (hold.status === 201 && Math.random() < 0.6) {
    post(`/bookings/${hold.json().id}/cancel`, 'cancel', user());
  }
}

// L3: hot seats. 50 users fight over 10 seats and release the ones they win.
export function l3(data) {
  const hot = data.seats[Object.keys(data.seats)[1]].slice(0, 10);
  const userId = `${USER_PREFIX}hot${Math.floor(Math.random() * 50)}`;
  const hold = post('/bookings', 'hold', userId, { seatId: pick(hot) });
  if (hold.status === 201) post(`/bookings/${hold.json().id}/cancel`, 'cancel', userId);
}
