import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Story, StoryLanguage } from '@/data/stories';
import { apiBaseUrl } from '@/services/narrationService';

const CACHE_KEY = 'biboystories.remote_stories';
const LANGUAGES: StoryLanguage[] = ['English', 'Tagalog', 'Spanish', 'Korean', 'Japanese', 'Indonesian', 'Chinese'];

export async function loadCachedStories(): Promise<Story[]> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Story[]) : [];
  } catch {
    return [];
  }
}

/** New stories created by the server's daily scheduler; returns null when the API is unreachable. */
export async function fetchRemoteStories(): Promise<Story[] | null> {
  const base = apiBaseUrl();
  if (!base) {
    return null;
  }
  try {
    const response = await fetch(`${base}/stories`);
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as {
      stories?: {
        id?: unknown;
        title?: unknown;
        genre?: unknown;
        language?: unknown;
        synopsis?: unknown;
        episode_count?: unknown;
        created_at?: unknown;
      }[];
    };
    const stories: Story[] = [];
    for (const item of payload.stories ?? []) {
      if (
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.genre === 'string' &&
        typeof item.synopsis === 'string' &&
        typeof item.episode_count === 'number' &&
        LANGUAGES.includes(item.language as StoryLanguage)
      ) {
        stories.push({
          id: item.id,
          title: item.title,
          genre: item.genre,
          language: item.language as StoryLanguage,
          synopsis: item.synopsis,
          episodeCount: item.episode_count,
          format: 'audio_text',
          featuredForVideo: false,
          addedOn: typeof item.created_at === 'string' ? item.created_at.slice(0, 10) : undefined,
        });
      }
    }
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(stories));
    return stories;
  } catch {
    return null;
  }
}
