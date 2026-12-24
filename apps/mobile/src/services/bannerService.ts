import AsyncStorage from '@react-native-async-storage/async-storage';

import { apiBaseUrl } from '@/services/narrationService';

const BANNERS_CACHE_KEY = 'biboystories.story_banners';

/** Story id to banner image URL. */
export type BannerUrls = Record<string, string>;

export async function loadCachedBanners(): Promise<BannerUrls> {
  try {
    const raw = await AsyncStorage.getItem(BANNERS_CACHE_KEY);
    return raw ? (JSON.parse(raw) as BannerUrls) : {};
  } catch {
    return {};
  }
}

/** Banners generated so far by the API's banner worker; null when the API is unreachable. */
export async function fetchBanners(): Promise<BannerUrls | null> {
  const base = apiBaseUrl();
  if (!base) {
    return null;
  }
  try {
    const response = await fetch(`${base}/stories/banners`);
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as { banners?: { story_id?: unknown; image_path?: unknown }[] };
    const urls: BannerUrls = {};
    for (const banner of payload.banners ?? []) {
      if (typeof banner.story_id === 'string' && typeof banner.image_path === 'string') {
        urls[banner.story_id] = `${base}${banner.image_path}`;
      }
    }
    await AsyncStorage.setItem(BANNERS_CACHE_KEY, JSON.stringify(urls));
    return urls;
  } catch {
    return null;
  }
}
