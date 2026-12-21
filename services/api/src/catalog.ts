import { readFile } from 'node:fs/promises';

/** Story catalog exported from the app by apps/mobile/scripts/export-story-catalog.ts. */

export type Mood =
  | 'announce'
  | 'mysterious'
  | 'ominous'
  | 'tense'
  | 'urgent'
  | 'whisper'
  | 'somber'
  | 'tender'
  | 'warm'
  | 'hopeful'
  | 'playful'
  | 'excited'
  | 'dramatic';

export type MoodDelivery = {
  rate: number;
  pitch: number;
  volume: number;
  style: string;
  pause_after_ms: number;
};

export type Beat = { mood: Mood; text: string };

export type CatalogStory = {
  id: string;
  title: string;
  genre: string;
  language: string;
  synopsis: string;
  episode_count: number;
  voices: { edge: { voice: string; rate: string; pitch: string }; gemini: string };
  episode1: { hash: string; beats: Beat[] };
};

type Catalog = { moods: Record<Mood, MoodDelivery>; stories: CatalogStory[] };

const CATALOG_FILE = new URL('../data/story-catalog.json', import.meta.url);

let catalog: Catalog = { moods: {} as Record<Mood, MoodDelivery>, stories: [] };
const byId = new Map<string, CatalogStory>();

export async function loadCatalog(): Promise<void> {
  catalog = JSON.parse(await readFile(CATALOG_FILE, 'utf8')) as Catalog;
  byId.clear();
  for (const story of catalog.stories) {
    byId.set(story.id, story);
  }
}

/** Adds or replaces a story created at runtime (stored in generated_stories). */
export function registerStory(story: CatalogStory): void {
  if (!byId.has(story.id)) {
    catalog.stories = [...catalog.stories, story];
  }
  byId.set(story.id, story);
}

export function catalogStories(): CatalogStory[] {
  return catalog.stories;
}
export function getCatalogStory(storyId: string): CatalogStory | undefined {
  return byId.get(storyId);
}

export function moodDelivery(mood: Mood): MoodDelivery {
  return catalog.moods[mood] ?? catalog.moods.warm;
}

export const MOOD_NAMES = Object.freeze([
  'mysterious',
  'ominous',
  'tense',
  'urgent',
  'whisper',
  'somber',
  'tender',
  'warm',
  'hopeful',
  'playful',
  'excited',
  'dramatic',
] as const satisfies readonly Mood[]);

const EPISODE_LABELS: Record<string, (n: number) => string> = {
  English: (n) => `Episode ${n}.`,
  Tagalog: (n) => `Kabanata ${n}.`,
  Spanish: (n) => `Episodio ${n}.`,
  Korean: (n) => `${n}화.`,
  Japanese: (n) => `第${n}話。`,
  Indonesian: (n) => `Episode ${n}.`,
  Chinese: (n) => `第${n}集。`,
};

/** Languages the app supports (StoryLanguage in apps/mobile/src/data/stories.ts). */
export const STORY_LANGUAGES = Object.freeze(Object.keys(EPISODE_LABELS));

/** Display name for an edge-tts voice id, e.g. "fil-PH-AngeloNeural" -> "Angelo". */
export function edgeVoiceName(voice: string): string {
  return /-([A-Za-z]+?)(?:Multilingual)?Neural$/.exec(voice)?.[1] ?? voice;
}

/** Opening line of an episode, matching the Episode 1 scripts. */
export function announceBeat(story: CatalogStory, episode: number): Beat {
  const label = (EPISODE_LABELS[story.language] ?? EPISODE_LABELS.English!)(episode);
  const stop = story.language === 'Japanese' || story.language === 'Chinese' ? '。' : '.';
  return { mood: 'announce', text: `${story.title}${stop} <short pause> ${label}` };
}

export function stripVocalTags(text: string): string {
  return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Mirrors splitSentences in apps/mobile/src/data/narration.ts. */
export function splitSentences(text: string): string[] {
  const parts = text.match(/[^.!?。！？]+[.!?。！？…"”’」』]*/g) ?? [text];
  return parts.map((part) => part.trim()).filter(Boolean);
}
