-- Stories created by the daily scheduler once every catalog story is complete.
CREATE TABLE IF NOT EXISTS generated_stories (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  genre TEXT NOT NULL,
  language TEXT NOT NULL,
  synopsis TEXT NOT NULL,
  episode_count INTEGER NOT NULL CHECK (episode_count >= 2),
  voices JSONB NOT NULL,
  episode1 JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One row per scheduled job: the day it last picked a story, and which story.
CREATE TABLE IF NOT EXISTS scheduler_state (
  job TEXT PRIMARY KEY,
  last_run_on DATE,
  story_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
