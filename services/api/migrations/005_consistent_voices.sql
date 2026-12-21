-- Every episode of a story now uses the story's own edge-tts narrator, and only
-- Episode 1 opens with the title and episode number.

-- Gemini-voiced Episode 1 narrations of bundled stories: the app plays the
-- bundled Episode 1, in the same voice as the generated episodes.
DELETE FROM story_narrations WHERE story_id NOT IN (SELECT id FROM generated_stories);

-- Episodes that opened with "Title. Episode N.", or were re-voiced with Gemini.
-- Listener demand is kept, so the episode worker writes them again.
DELETE FROM story_episodes WHERE beats->0->>'mood' = 'announce' OR voice_engine = 'gemini';
