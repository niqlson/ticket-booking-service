-- Time columns become timestamptz, so an instant no longer depends on the session time zone
-- (a `timestamp` column stored the zone's wall-clock time for now() and CURRENT_TIMESTAMP).
--
-- Prisma wrote every existing value as UTC wall-clock time into the `timestamp` column, so the
-- conversion reads them as UTC explicitly. A plain SET DATA TYPE would read them in the zone of
-- the session that runs the migration and shift them. Rows written by the column default
-- (created_at) under a non-UTC server zone cannot be repaired here; the databases that exist
-- when this runs are development ones with UTC servers.

-- AlterTable
ALTER TABLE "events"
  ALTER COLUMN "starts_at" SET DATA TYPE TIMESTAMPTZ(3) USING "starts_at" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "bookings"
  ALTER COLUMN "expires_at" SET DATA TYPE TIMESTAMPTZ(3) USING "expires_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" SET DATA TYPE TIMESTAMPTZ(3) USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "updated_at" SET DATA TYPE TIMESTAMPTZ(3) USING "updated_at" AT TIME ZONE 'UTC';
