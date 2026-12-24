-- One row each time a listener starts an episode; ranks the "Hot" row on Home.
CREATE TABLE IF NOT EXISTS story_plays (
  id BIGSERIAL PRIMARY KEY,
  story_id TEXT NOT NULL,
  episode_number INTEGER NOT NULL,
  device_id TEXT,
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS story_plays_played_at_idx ON story_plays (played_at);
