import AsyncStorage from '@react-native-async-storage/async-storage';

import { apiBaseUrl } from '@/services/narrationService';
import { getDeviceId } from '@/services/videoWaitlistService';

const HOT_CACHE_KEY = 'biboystories.hot_story_ids';

/** Reports that an episode started playing; feeds the "Hot" row. Fire-and-forget. */
export function recordPlay(storyId: string, episode: number): void {
  const base = apiBaseUrl();
  if (!base) {
    return;
  }
  void getDeviceId()
    .then((deviceId) =>
      fetch(`${base}/stories/${encodeURIComponent(storyId)}/plays`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-device-id': deviceId },
        body: JSON.stringify({ episode }),
      }),
    )
    .catch(() => undefined);
}

export async function loadCachedHotStoryIds(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(HOT_CACHE_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

/** Story ids ranked by recent listeners; null when the API is unreachable. */
export async function fetchHotStoryIds(): Promise<string[] | null> {
  const base = apiBaseUrl();
  if (!base) {
    return null;
  }
  try {
    const response = await fetch(`${base}/stories/hot`);
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as { stories?: { story_id?: unknown }[] };
    const ids = (payload.stories ?? [])
      .map((item) => item.story_id)
      .filter((id): id is string => typeof id === 'string');
    await AsyncStorage.setItem(HOT_CACHE_KEY, JSON.stringify(ids));
    return ids;
  } catch {
    return null;
  }
}
