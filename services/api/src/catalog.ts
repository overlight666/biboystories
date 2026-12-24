import { readFile } from 'node:fs/promises';

/** Story catalog exported from the app by apps/mobile/scripts/export-story-catalog.ts. */

export type Mood =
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
  /** Speaking-rate offset (%) added to the story's base rate. */
  rate: number;
  /** Volume offset (%). */
  volume: number;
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

/** Languages the app supports (StoryLanguage in apps/mobile/src/data/stories.ts). */
export const STORY_LANGUAGES = Object.freeze(['English', 'Tagalog', 'Spanish', 'Korean', 'Japanese', 'Indonesian', 'Chinese']);

/** Display name for an edge-tts voice id, e.g. "fil-PH-AngeloNeural" -> "Angelo". */
export function edgeVoiceName(voice: string): string {
  return /-([A-Za-z]+?)(?:Multilingual)?Neural$/.exec(voice)?.[1] ?? voice;
}

export function stripVocalTags(text: string): string {
  return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Mirrors splitSentences in apps/mobile/src/data/narration.ts. */
export function splitSentences(text: string): string[] {
  const parts = text.match(/[^.!?。！？]+[.!?。！？…"”’」』]*/g) ?? [text];
  return parts.map((part) => part.trim()).filter(Boolean);
}
