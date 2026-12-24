-- Key art for each story, generated a few per day by the banner worker.
CREATE TABLE IF NOT EXISTS story_banners (
  story_id TEXT PRIMARY KEY,
  image BYTEA NOT NULL,
  mime_type TEXT NOT NULL,
  model TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS story_banners_created_at_idx ON story_banners (created_at);
