-- Episodes listeners are about to play, kept apart from wanted_through (which the
-- daily scheduler raises to a story's last episode) so the episode worker always
-- writes the next episode for someone listening before background completion.
ALTER TABLE story_episode_demand ADD COLUMN IF NOT EXISTS listener_through INTEGER NOT NULL DEFAULT 0;
ALTER TABLE story_episode_demand ADD COLUMN IF NOT EXISTS listener_requested_at TIMESTAMPTZ;
