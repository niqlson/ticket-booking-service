-- The atomic hold (BookingsRepository.hold) as one function, so the app makes one round trip
-- instead of six (BEGIN, four statements, COMMIT). It runs the same four statements in the same
-- order; each one still sees the commits of the holder it waited for, because a plpgsql function
-- takes a new snapshot per statement in READ COMMITTED. The partial unique index
-- "bookings_active_seat_key" stays the safety net.
CREATE FUNCTION hold_seat(
  p_seat_id uuid,
  p_user_id text,
  p_now timestamptz,
  p_expires_at timestamptz
)
RETURNS TABLE (
  kind text,
  id uuid,
  seat_id uuid,
  user_id text,
  status "BookingStatus",
  expires_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM 1 FROM seats s WHERE s.id = p_seat_id FOR UPDATE;

  UPDATE bookings b SET status = 'EXPIRED', updated_at = p_now
  WHERE b.seat_id = p_seat_id AND b.status = 'HELD' AND b.expires_at <= p_now;

  RETURN QUERY
    SELECT 'occupied'::text, b.id, b.seat_id, b.user_id, b.status, b.expires_at, b.created_at, b.updated_at
    FROM bookings b
    WHERE b.seat_id = p_seat_id
      AND (b.status = 'CONFIRMED' OR (b.status = 'HELD' AND b.expires_at > p_now))
    LIMIT 1;
  IF FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
    INSERT INTO bookings (id, seat_id, user_id, status, expires_at, created_at, updated_at)
    VALUES (gen_random_uuid(), p_seat_id, p_user_id, 'HELD', p_expires_at, p_now, p_now)
    RETURNING 'created'::text, bookings.id, bookings.seat_id, bookings.user_id, bookings.status,
      bookings.expires_at, bookings.created_at, bookings.updated_at;
END;
$$;
