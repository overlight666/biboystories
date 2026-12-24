import { MOOD_NAMES, stripVocalTags, type Beat, type CatalogStory, type Mood } from './catalog.js';
import { generateJson } from './geminiText.js';

/** Writes the next episode of a story with a Gemini text model, continuing from earlier episodes. */

export type PriorEpisode = { number: number; title: string; summary: string; beats: Beat[] };
export type WrittenEpisode = { title: string; summary: string; beats: Beat[] };

export const VOCAL_TAGS = ['<sigh>', '<gasp>', '<breath>', '<chuckle>', '<short pause>', '<long pause>'];

export const BEATS_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      mood: { type: 'STRING', enum: [...MOOD_NAMES] },
      text: { type: 'STRING' },
    },
    required: ['mood', 'text'],
  },
};

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING', description: 'Catchy episode title in the story language, 2-6 words, teasing the episode\'s hook or twist without spoiling it.' },
    summary: {
      type: 'STRING',
      description:
        'English recap of exactly what happens in the beats you wrote (nothing else), max 60 words: events, character names, and the closing hook.',
    },
    beats: BEATS_SCHEMA,
  },
  required: ['title', 'summary', 'beats'],
};

function arcStage(episode: number, total: number): string {
  const progress = episode / total;
  if (episode >= total) return 'FINAL EPISODE: resolve the central conflict and give a satisfying ending. No cliffhanger.';
  if (episode >= total - 2) return 'Finale run-up: converge every thread toward the climax.';
  if (progress < 0.15) return 'Early setup: deepen the characters and the central conflict, introduce allies and rivals.';
  if (progress < 0.45) return 'Rising action: complications multiply and stakes escalate.';
  if (progress < 0.55) return 'Midpoint: deliver a major twist that reframes the story.';
  if (progress < 0.85) return 'Escalation: setbacks, betrayals and hard choices; things get worse.';
  return 'Darkest stretch before the climax: the protagonist is pushed to the edge.';
}

function scriptText(beats: Beat[]): string {
  return beats.map((beat) => stripVocalTags(beat.text)).join(' ');
}

/** Length, tag and style rules shared by every script the writer produces. */
export function scriptRules(language: string): string[] {
  const cjk = ['Korean', 'Japanese', 'Chinese'].includes(language);
  return [
    `- Write every beat natively in ${language}.`,
    '- 5 or 6 beats. Do NOT mention the series title or episode number; start straight in the story.',
    cjk
      ? '- 220-350 characters in total; each sentence under 45 characters, ending with proper punctuation.'
      : '- 90-140 words in total; each sentence under 90 characters.',
    '- Each beat is 1-2 sentences performed in its mood. Vary moods to give an emotional arc that fits the genre.',
    '- Write for the ear, like a gifted storyteller talking to one listener late at night: everyday spoken words, contractions, a mix of short and longer sentences, the odd fragment for impact.',
    '- Let punctuation carry the rhythm: commas for breaths, "..." for a hesitation, an em dash for a sharp turn. Avoid lists, formal phrasing, ALL-CAPS words and anything that reads like a summary.',
    `- At most 1 inline vocal tag in total, only from: ${VOCAL_TAGS.join(' ')}. Keep tags in English. No stage directions in words.`,
    '- Original prose, suitable for a general audience.',
  ];
}

/** Keeps beats with a known mood and text, and drops vocal tags outside the allowed set. */
export function cleanBeats(raw: unknown): Beat[] {
  if (!Array.isArray(raw)) {
    throw new Error('writer returned no beats');
  }
  const beats = raw
    .map((beat) => beat as { mood?: unknown; text?: unknown })
    .filter(
      (beat): beat is Beat =>
        typeof beat.text === 'string' &&
        beat.text.trim().length > 0 &&
        (MOOD_NAMES as readonly string[]).includes(String(beat.mood)),
    )
    .map((beat) => ({
      mood: beat.mood as Mood,
      text: beat.text.replace(/<([^>]+)>/g, (tag) => (VOCAL_TAGS.includes(tag.toLowerCase()) ? tag.toLowerCase() : ' ')).trim(),
    }));
  if (beats.length < 3) {
    throw new Error('writer returned too few beats');
  }
  return beats.slice(0, 7);
}

function buildPrompt(story: CatalogStory, episode: number, prior: PriorEpisode[]): string {
  const previous = prior[prior.length - 1];
  const recaps = prior
    .filter((item) => item.number > 1)
    .map((item) => `Episode ${item.number} "${item.title}": ${item.summary}`)
    .join('\n');

  return [
    `You are the head writer of a serialized ${story.genre} audio drama for a mobile app.`,
    `Series: "${story.title}". Language: ${story.language}. ${story.episode_count} episodes in total.`,
    `Premise: ${story.synopsis}`,
    '',
    `Episode 1 script: ${scriptText(story.episode1.beats)}`,
    recaps ? `\nStory so far:\n${recaps}` : '',
    previous && previous.number > 1 ? `\nFull script of episode ${previous.number}: ${scriptText(previous.beats)}` : '',
    '',
    `Write episode ${episode} of ${story.episode_count}. ${arcStage(episode, story.episode_count)}`,
    'Rules:',
    `- Keep names, places and facts consistent with earlier episodes. Pick up directly from where episode ${episode - 1} ended.`,
    episode >= story.episode_count
      ? '- End with a resolution.'
      : '- End on a cliffhanger (often mood dramatic, ominous or whisper).',
    ...scriptRules(story.language),
  ]
    .filter((line) => line !== '')
    .join('\n');
}

function validate(raw: unknown): WrittenEpisode {
  const value = raw as { title?: unknown; summary?: unknown; beats?: unknown };
  if (typeof value.title !== 'string' || typeof value.summary !== 'string') {
    throw new Error('episode writer returned an unexpected shape');
  }
  return { title: value.title.trim(), summary: value.summary.trim(), beats: cleanBeats(value.beats) };
}

export async function writeEpisode(story: CatalogStory, episode: number, prior: PriorEpisode[]): Promise<WrittenEpisode> {
  return generateJson(buildPrompt(story, episode, prior), RESPONSE_SCHEMA, validate);
}
