-- biboystories Video Stories waitlist (Railway Postgres)
-- Applied once by `npm run migrate` (runs first in `npm run start` on every deploy) and recorded in schema_migrations.
-- No login is required: the mobile app sends a device_id generated on-device,
-- and only the API connects to the database.

CREATE TABLE IF NOT EXISTS video_waitlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id TEXT UNIQUE NOT NULL CHECK (char_length(device_id) >= 8),
  push_token TEXT,
  email TEXT,
  preferred_genres TEXT[] NOT NULL DEFAULT '{}',
  upvoted_story_ids TEXT[] NOT NULL DEFAULT '{}',
  platform TEXT,
  app_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE video_waitlist IS
  'Anonymous Video Stories waitlist. device_id is generated on-device and stored in AsyncStorage.';
COMMENT ON COLUMN video_waitlist.platform IS
  'ios or android';
