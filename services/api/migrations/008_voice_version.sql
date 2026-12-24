-- Narration style generation. The re-voice worker re-renders episodes voiced
-- with an older style from their stored beats (see VOICE_VERSION in voices.ts).
ALTER TABLE story_episodes ADD COLUMN IF NOT EXISTS voice_version INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS story_episodes_voice_version_idx ON story_episodes (voice_version, episode_number);
