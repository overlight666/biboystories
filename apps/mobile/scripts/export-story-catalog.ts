/// <reference types="node" />
/**
 * Exports the story catalog for the API's narration and episode workers
 * (services/api/src/workers.ts): story details, voices, mood delivery settings
 * and each story's Episode 1 script. Rerun and redeploy the API whenever stories,
 * narration scripts or voices change; changed Episode 1 scripts are re-narrated.
 *
 *   npx tsx scripts/export-story-catalog.ts
 *
 * Writes services/api/data/story-catalog.json.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { narrationBeats } from '../src/data/narration';
import { STORIES } from '../src/data/stories';
import { STORY_VOICES } from '../src/data/storyVoices';
import { MOODS } from './narrationMoods';

const OUT = join(import.meta.dirname, '../../../services/api/data/story-catalog.json');

const stories = STORIES.map((story) => {
  const voice = STORY_VOICES[story.id];
  if (!voice?.geminiVoice) {
    throw new Error(`${story.id} has no geminiVoice; run scripts/generate-story-audio.ts first`);
  }
  const beats = narrationBeats(story);
  const hash = createHash('sha256')
    .update(JSON.stringify({ voice: voice.geminiVoice, beats, moods: beats.map((beat) => MOODS[beat.mood]) }))
    .digest('hex')
    .slice(0, 16);
  return {
    id: story.id,
    title: story.title,
    genre: story.genre,
    language: story.language,
    synopsis: story.synopsis,
    episode_count: story.episodeCount,
    voices: {
      edge: { voice: voice.voice, rate: voice.rate, pitch: voice.pitch },
      gemini: voice.geminiVoice,
    },
    episode1: { hash, beats },
  };
});

const moods = Object.fromEntries(
  Object.entries(MOODS).map(([mood, delivery]) => [
    mood,
    {
      rate: delivery.rate,
      pitch: delivery.pitch,
      volume: delivery.volume,
      style: delivery.style,
      pause_after_ms: delivery.pauseAfter,
    },
  ]),
);

mkdirSync(join(OUT, '..'), { recursive: true });
writeFileSync(OUT, `${JSON.stringify({ moods, stories }, null, 2)}\n`);
console.log(`Wrote ${stories.length} stories to ${OUT}`);
