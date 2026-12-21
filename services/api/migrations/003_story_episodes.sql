-- Episodes 2+ are written on demand by the episode worker (Gemini text), voiced
-- immediately with edge-tts, and later re-voiced with Gemini TTS as quota allows.
-- Episode 1 lives in the app bundle and in story_narrations.

CREATE TABLE IF NOT EXISTS story_episodes (
  story_id TEXT NOT NULL,
  episode_number INTEGER NOT NULL CHECK (episode_number >= 2),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  beats JSONB NOT NULL,
  voice_engine TEXT NOT NULL CHECK (voice_engine IN ('edge', 'gemini')),
  voice TEXT NOT NULL,
  audio BYTEA NOT NULL,
  duration_seconds REAL NOT NULL,
  subtitles JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (story_id, episode_number)
);

CREATE INDEX IF NOT EXISTS story_episodes_edge_idx ON story_episodes (episode_number) WHERE voice_engine = 'edge';

COMMENT ON COLUMN story_episodes.beats IS 'Performed script: array of { mood, text } including the opening announce beat.';
COMMENT ON COLUMN story_episodes.summary IS 'English recap used as continuity context when writing later episodes.';

-- Highest episode listeners have asked for, per story. The worker generates
-- episodes in order until it reaches this number.
CREATE TABLE IF NOT EXISTS story_episode_demand (
  story_id TEXT PRIMARY KEY,
  wanted_through INTEGER NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
