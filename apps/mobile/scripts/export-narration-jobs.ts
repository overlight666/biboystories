/// <reference types="node" />
/**
 * Exports every story's performed script for the API's Gemini narration worker
 * (services/api/src/narrationWorker.ts). Rerun and redeploy the API whenever
 * narration scripts, stories or voices change; changed stories are re-narrated.
 *
 *   npx tsx scripts/export-narration-jobs.ts
 *
 * Writes services/api/data/narration-jobs.json.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { narrationBeats, splitSentences, stripVocalTags } from '../src/data/narration';
import { STORIES } from '../src/data/stories';
import { STORY_VOICES } from '../src/data/storyVoices';
import { MOODS } from './narrationMoods';

const OUT = join(import.meta.dirname, '../../../services/api/data/narration-jobs.json');

const stories = STORIES.map((story) => {
  const voice = STORY_VOICES[story.id]?.geminiVoice;
  if (!voice) {
    throw new Error(`${story.id} has no geminiVoice; run scripts/generate-story-audio.ts first`);
  }
  const beats = narrationBeats(story).map((beat) => {
    const mood = MOODS[beat.mood];
    return {
      text: beat.text,
      style: mood.style,
      pause_after_ms: mood.pauseAfter,
      lines: splitSentences(stripVocalTags(beat.text)),
    };
  });
  const hash = createHash('sha256').update(JSON.stringify({ voice, beats })).digest('hex').slice(0, 16);
  return { id: story.id, voice, hash, beats };
});

mkdirSync(join(OUT, '..'), { recursive: true });
writeFileSync(OUT, `${JSON.stringify({ stories }, null, 2)}\n`);
console.log(`Wrote ${stories.length} narration jobs to ${OUT}`);
