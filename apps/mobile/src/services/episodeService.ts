import AsyncStorage from '@react-native-async-storage/async-storage';

import { apiBaseUrl, isCue, type RemoteNarration } from '@/services/narrationService';

/** An episode (2 and later) written and voiced on demand by the API. */
export type RemoteEpisode = RemoteNarration & { title: string };

export type StoryEpisodes = {
  /** Generated episodes keyed by episode number. */
  episodes: Record<number, RemoteEpisode>;
  /** Highest episode listeners have asked the server to prepare. */
  wantedThrough: number;
  /** Newest episode that's ready to play (1 when nothing has been generated yet). */
  newestReady: number;
  /** True while the server is still writing requested episodes. */
  generating: boolean;
};

const cacheKey = (storyId: string) => `biboystories.episodes.${storyId}`;

export const EMPTY_EPISODES: StoryEpisodes = { episodes: {}, wantedThrough: 1, newestReady: 1, generating: false };

export function episodesAvailable(): boolean {
  return apiBaseUrl() !== undefined;
}

function parse(base: string, payload: unknown): StoryEpisodes | null {
  const data = payload as {
    wanted_through?: unknown;
    generating?: unknown;
    episodes?: {
      episode_number?: unknown;
      title?: unknown;
      voice?: unknown;
      subtitles?: unknown;
      audio_path?: unknown;
    }[];
  };
  if (!Array.isArray(data.episodes)) {
    return null;
  }
  const episodes: Record<number, RemoteEpisode> = {};
  for (const item of data.episodes) {
    if (
      typeof item.episode_number === 'number' &&
      typeof item.title === 'string' &&
      typeof item.voice === 'string' &&
      typeof item.audio_path === 'string' &&
      Array.isArray(item.subtitles) &&
      item.subtitles.every(isCue)
    ) {
      episodes[item.episode_number] = {
        uri: `${base}${item.audio_path}`,
        title: item.title,
        voice: item.voice,
        subtitles: item.subtitles,
      };
    }
  }
  let newestReady = 1;
  while (episodes[newestReady + 1]) {
    newestReady += 1;
  }
  return {
    episodes,
    newestReady,
    wantedThrough: typeof data.wanted_through === 'number' ? data.wanted_through : 1,
    generating: data.generating === true,
  };
}

export async function loadCachedEpisodes(storyId: string): Promise<StoryEpisodes | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(storyId));
    return raw ? (JSON.parse(raw) as StoryEpisodes) : null;
  } catch {
    return null;
  }
}

async function call(storyId: string, through?: number): Promise<StoryEpisodes | null> {
  const base = apiBaseUrl();
  if (!base) {
    return null;
  }
  try {
    const path = `${base}/stories/${encodeURIComponent(storyId)}/episodes`;
    const response = await fetch(
      through === undefined ? path : `${path}/request`,
      through === undefined
        ? undefined
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ through }) },
    );
    if (!response.ok) {
      return null;
    }
    const parsed = parse(base, await response.json());
    if (parsed) {
      await AsyncStorage.setItem(cacheKey(storyId), JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Generated episodes for a story; returns null when the API is unreachable. */
export function fetchEpisodes(storyId: string): Promise<StoryEpisodes | null> {
  return call(storyId);
}

/** Asks the server to prepare episodes up to `through` (it caps how far ahead). */
export function requestEpisodes(storyId: string, through: number): Promise<StoryEpisodes | null> {
  return call(storyId, through);
}
