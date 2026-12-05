import type { RunningApp } from './app-process.js';

export interface Reply<T = unknown> {
  status: number;
  /** The X-Request-Id response header: the app's processId for this request. */
  requestId: string | null;
  body: T;
}

/** One HTTP call to the running app as `userId` (no X-User-Id header when it is undefined). */
export async function call<T = unknown>(
  app: RunningApp,
  method: 'GET' | 'POST',
  path: string,
  options: { userId?: string; body?: unknown } = {},
): Promise<Reply<T>> {
  const headers: Record<string, string> = {};
  if (options.userId !== undefined) headers['x-user-id'] = options.userId;
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${app.baseUrl}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return {
    status: res.status,
    requestId: res.headers.get('x-request-id'),
    body: (await res.json()) as T,
  };
}

export interface EventDto {
  id: string;
  name: string;
}
export interface SeatDto {
  id: string;
  label: string;
  available: boolean;
}
export interface BookingDto {
  id: string;
  seatId: string;
  userId: string;
  status: string;
  expiresAt: string;
}
export interface ErrorDto {
  error: { code: string; message: string };
  processId: string;
}
