import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import {
  AndroidImportance,
  IosAuthorizationStatus,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { getStoryById } from '@/data/stories';

export type VideoStoriesStatus = 'coming_soon' | 'beta' | 'live';
export type WaitlistOptInStatus = 'subscribed' | 'denied' | 'error';
export type WaitlistSource = 'home_banner' | 'video_tab' | 'story_detail' | 'settings';
export type AnalyticsEventName =
  | 'video_teaser_viewed'
  | 'video_teaser_dismissed'
  | 'video_waitlist_opt_in'
  | 'video_genre_voted'
  | 'video_story_upvoted';

export type OptInResult = {
  status: WaitlistOptInStatus;
};

export type WaitlistSnapshot = {
  deviceId: string;
  subscribed: boolean;
  email: string | null;
  pushToken: string | null;
  preferredGenres: string[];
  upvotedStoryIds: string[];
};

type WaitlistRow = {
  device_id: string;
  push_token: string | null;
  email: string | null;
  preferred_genres: string[] | null;
  upvoted_story_ids: string[] | null;
  platform: string | null;
  app_version: string | null;
};

type LocalWaitlistState = {
  subscribed: boolean;
  email: string | null;
  pushToken: string | null;
  preferredGenres: string[];
  upvotedStoryIds: string[];
};

const DEVICE_ID_KEY = 'biboystories.device_id';
const WAITLIST_STATE_KEY = 'biboystories.video_waitlist_state';
const BANNER_DISMISSED_AT_KEY = 'biboystories.video_teaser_banner_dismissed_at';
const SESSION_COUNT_KEY = 'biboystories.session_count';
const BANNER_HIDE_MS = 14 * 24 * 60 * 60 * 1000;

/** Default launch flag. Prefer remote config from the Railway API when available. */
export const VIDEO_STORIES_STATUS: VideoStoriesStatus = 'coming_soon';

const EMPTY_STATE: LocalWaitlistState = {
  subscribed: false,
  email: null,
  pushToken: null,
  preferredGenres: [],
  upvotedStoryIds: [],
};

let cachedDeviceId: string | null = null;
let cachedClient: SupabaseClient | null = null;
let cachedStatus: VideoStoriesStatus | null = null;

function isVideoStoriesStatus(value: unknown): value is VideoStoriesStatus {
  return value === 'coming_soon' || value === 'beta' || value === 'live';
}

function cleanEnv(value: string | undefined): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function platformName(): string {
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    return Platform.OS;
  }
  return Platform.OS;
}

function appVersion(): string {
  return Constants.expoConfig?.version ?? '1.0.0';
}

function easProjectId(): string | undefined {
  const extra = Constants.expoConfig?.extra;
  const extraProjectId =
    extra && typeof extra === 'object' && extra !== null && 'eas' in extra
      ? (extra.eas as { projectId?: unknown } | undefined)?.projectId
      : undefined;

  const fromEnv = cleanEnv(process.env.EXPO_PUBLIC_EAS_PROJECT_ID);
  if (fromEnv) {
    return fromEnv;
  }
  if (typeof Constants.easConfig?.projectId === 'string' && Constants.easConfig.projectId.length > 0) {
    return Constants.easConfig.projectId;
  }
  if (typeof extraProjectId === 'string' && extraProjectId.length > 0) {
    return extraProjectId;
  }
  return undefined;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) {
    return fallback;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export async function getDeviceId(): Promise<string> {
  if (cachedDeviceId) {
    return cachedDeviceId;
  }

  const existing = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (existing && existing.length >= 8) {
    cachedDeviceId = existing;
    return existing;
  }

  const created = Crypto.randomUUID();
  await AsyncStorage.setItem(DEVICE_ID_KEY, created);
  cachedDeviceId = created;
  return created;
}

async function readLocalState(): Promise<LocalWaitlistState> {
  const stored = await readJson<Partial<LocalWaitlistState>>(WAITLIST_STATE_KEY, {});
  return {
    subscribed: stored.subscribed === true,
    email: typeof stored.email === 'string' ? stored.email : null,
    pushToken: typeof stored.pushToken === 'string' ? stored.pushToken : null,
    preferredGenres: Array.isArray(stored.preferredGenres)
      ? stored.preferredGenres.filter((item): item is string => typeof item === 'string')
      : [],
    upvotedStoryIds: Array.isArray(stored.upvotedStoryIds)
      ? stored.upvotedStoryIds.filter((item): item is string => typeof item === 'string')
      : [],
  };
}

async function writeLocalState(state: LocalWaitlistState): Promise<void> {
  await writeJson(WAITLIST_STATE_KEY, state);
}

async function getSupabase(): Promise<SupabaseClient | null> {
  const url = cleanEnv(process.env.EXPO_PUBLIC_SUPABASE_URL);
  const anonKey = cleanEnv(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
  if (!url || !anonKey) {
    return null;
  }

  const deviceId = await getDeviceId();
  if (!cachedClient) {
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        headers: {
          'x-device-id': deviceId,
        },
      },
    });
  }
  return cachedClient;
}

function apiBaseUrl(): string | undefined {
  return cleanEnv(process.env.EXPO_PUBLIC_API_URL)?.replace(/\/$/, '');
}

async function persistRemote(row: WaitlistRow): Promise<void> {
  const supabase = await getSupabase();
  if (supabase) {
    const { error } = await supabase.from('video_waitlist').upsert(row, { onConflict: 'device_id' });
    if (!error) {
      return;
    }
  }

  const base = apiBaseUrl();
  if (!base) {
    if (!supabase) {
      return;
    }
    throw new Error('Waitlist sync failed');
  }

  const response = await fetch(`${base}/waitlist/upsert`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': row.device_id,
    },
    body: JSON.stringify(row),
  });
  if (!response.ok) {
    throw new Error(`Waitlist API upsert failed (${response.status})`);
  }
}

async function currentRow(overrides: Partial<WaitlistRow> = {}): Promise<WaitlistRow> {
  const deviceId = await getDeviceId();
  const local = await readLocalState();
  return {
    device_id: deviceId,
    push_token: overrides.push_token !== undefined ? overrides.push_token : local.pushToken,
    email: overrides.email !== undefined ? overrides.email : local.email,
    preferred_genres: overrides.preferred_genres ?? local.preferredGenres,
    upvoted_story_ids: overrides.upvoted_story_ids ?? local.upvotedStoryIds,
    platform: platformName(),
    app_version: appVersion(),
  };
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  await Notifications.setNotificationChannelAsync('video-waitlist', {
    name: 'Video Stories',
    importance: AndroidImportance.DEFAULT,
    vibrationPattern: [0, 180, 120, 180],
    lightColor: '#E8B86D',
  });
}

function permissionGranted(status: Notifications.NotificationPermissionsStatus): boolean {
  if (Platform.OS === 'ios') {
    const iosStatus = status.ios?.status;
    return (
      iosStatus === IosAuthorizationStatus.AUTHORIZED ||
      iosStatus === IosAuthorizationStatus.PROVISIONAL ||
      iosStatus === IosAuthorizationStatus.EPHEMERAL
    );
  }
  return status.granted || status.status === 'granted';
}

export function trackEvent(name: AnalyticsEventName, props: Record<string, unknown> = {}): void {
  // Stub: swap for PostHog, Firebase, or Amplitude without changing call sites.
  console.info('[biboystories:analytics]', name, props);
}

export async function getVideoStoriesStatus(): Promise<VideoStoriesStatus> {
  if (cachedStatus) {
    return cachedStatus;
  }

  const base = apiBaseUrl();
  if (base) {
    try {
      const response = await fetch(`${base}/config`);
      if (response.ok) {
        const payload = (await response.json()) as { video_stories_status?: unknown };
        if (isVideoStoriesStatus(payload.video_stories_status)) {
          cachedStatus = payload.video_stories_status;
          return cachedStatus;
        }
      }
    } catch {
      // Fall through to env / default.
    }
  }

  const fromEnv = cleanEnv(process.env.EXPO_PUBLIC_VIDEO_STORIES_STATUS);
  cachedStatus = isVideoStoriesStatus(fromEnv) ? fromEnv : VIDEO_STORIES_STATUS;
  return cachedStatus;
}

export async function getWaitlistSnapshot(): Promise<WaitlistSnapshot> {
  const deviceId = await getDeviceId();
  const local = await readLocalState();
  return {
    deviceId,
    subscribed: local.subscribed,
    email: local.email,
    pushToken: local.pushToken,
    preferredGenres: local.preferredGenres,
    upvotedStoryIds: local.upvotedStoryIds,
  };
}

export async function incrementSessionCount(): Promise<number> {
  const current = Number.parseInt((await AsyncStorage.getItem(SESSION_COUNT_KEY)) ?? '0', 10);
  const next = Number.isFinite(current) ? current + 1 : 1;
  await AsyncStorage.setItem(SESSION_COUNT_KEY, String(next));
  return next;
}

export async function getSessionCount(): Promise<number> {
  const current = Number.parseInt((await AsyncStorage.getItem(SESSION_COUNT_KEY)) ?? '0', 10);
  return Number.isFinite(current) ? current : 0;
}

export async function isBannerDismissed(): Promise<boolean> {
  const raw = await AsyncStorage.getItem(BANNER_DISMISSED_AT_KEY);
  if (!raw) {
    return false;
  }
  const dismissedAt = Number.parseInt(raw, 10);
  if (!Number.isFinite(dismissedAt)) {
    return false;
  }
  return Date.now() - dismissedAt < BANNER_HIDE_MS;
}

export async function dismissBanner(): Promise<void> {
  await AsyncStorage.setItem(BANNER_DISMISSED_AT_KEY, String(Date.now()));
  const sessionCount = await getSessionCount();
  trackEvent('video_teaser_dismissed', { session_count: sessionCount });
}

export async function optInWithPush(source: string): Promise<OptInResult> {
  try {
    await ensureAndroidChannel();

    const existing = await Notifications.getPermissionsAsync();
    let granted = permissionGranted(existing);
    if (!granted) {
      const requested = await Notifications.requestPermissionsAsync();
      granted = permissionGranted(requested);
    }

    if (!granted) {
      return { status: 'denied' };
    }

    let pushToken: string | null = null;
    const projectId = easProjectId();
    try {
      const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : {});
      pushToken = token.data;
    } catch (error) {
      console.warn('[biboystories] Expo push token unavailable', error);
    }

    const local = await readLocalState();
    const next: LocalWaitlistState = {
      ...local,
      subscribed: true,
      pushToken,
    };
    await writeLocalState(next);

    const row = await currentRow({ push_token: pushToken });
    try {
      await persistRemote(row);
    } catch (error) {
      console.warn('[biboystories] waitlist remote persist failed', error);
    }

    trackEvent('video_waitlist_opt_in', { method: 'push', source });
    return { status: 'subscribed' };
  } catch (error) {
    console.warn('[biboystories] optInWithPush failed', error);
    return { status: 'error' };
  }
}

export async function optInWithEmail(email: string, source: string): Promise<OptInResult> {
  const trimmed = email.trim().toLowerCase();
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  if (!valid) {
    return { status: 'error' };
  }

  try {
    const local = await readLocalState();
    const next: LocalWaitlistState = {
      ...local,
      subscribed: true,
      email: trimmed,
    };
    await writeLocalState(next);

    const row = await currentRow({ email: trimmed });
    try {
      await persistRemote(row);
    } catch (error) {
      console.warn('[biboystories] waitlist remote persist failed', error);
    }

    trackEvent('video_waitlist_opt_in', { method: 'email', source });
    return { status: 'subscribed' };
  } catch (error) {
    console.warn('[biboystories] optInWithEmail failed', error);
    return { status: 'error' };
  }
}

export async function savePreferredGenres(genres: string[]): Promise<void> {
  const unique = [...new Set(genres.map((genre) => genre.trim()).filter(Boolean))].slice(0, 2);
  const local = await readLocalState();
  const next: LocalWaitlistState = {
    ...local,
    preferredGenres: unique,
  };
  await writeLocalState(next);

  const row = await currentRow({ preferred_genres: unique });
  try {
    await persistRemote(row);
  } catch (error) {
    console.warn('[biboystories] genre persist failed', error);
  }

  trackEvent('video_genre_voted', { genres: unique });
}

export async function toggleStoryUpvote(storyId: string): Promise<string[]> {
  const local = await readLocalState();
  const hasVote = local.upvotedStoryIds.includes(storyId);
  const upvotedStoryIds = hasVote
    ? local.upvotedStoryIds.filter((id) => id !== storyId)
    : [...local.upvotedStoryIds, storyId];

  const next: LocalWaitlistState = {
    ...local,
    upvotedStoryIds,
  };
  await writeLocalState(next);

  const row = await currentRow({ upvoted_story_ids: upvotedStoryIds });
  try {
    await persistRemote(row);
  } catch (error) {
    console.warn('[biboystories] upvote persist failed', error);
  }

  if (!hasVote) {
    trackEvent('video_story_upvoted', {
      story_id: storyId,
      genre: getStoryById(storyId)?.genre ?? null,
    });
  }

  return upvotedStoryIds;
}

export async function unsubscribeFromWaitlist(): Promise<void> {
  const local = await readLocalState();
  const next: LocalWaitlistState = {
    ...EMPTY_STATE,
    preferredGenres: local.preferredGenres,
    upvotedStoryIds: local.upvotedStoryIds,
  };
  await writeLocalState(next);

  const deviceId = await getDeviceId();
  const supabase = await getSupabase();
  if (supabase) {
    const { error } = await supabase.rpc('unsubscribe_video_waitlist');
    if (!error) {
      return;
    }
    await supabase
      .from('video_waitlist')
      .update({ push_token: null, email: null })
      .eq('device_id', deviceId);
  }

  const base = apiBaseUrl();
  if (base) {
    await fetch(`${base}/waitlist/unsubscribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-device-id': deviceId,
      },
      body: JSON.stringify({ device_id: deviceId }),
    });
  }
}
