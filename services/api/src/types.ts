export type VideoStoriesStatus = 'coming_soon' | 'beta' | 'live';

export type WaitlistPlatform = 'ios' | 'android' | 'web' | 'unknown';

export type WaitlistRecord = {
  id: string;
  device_id: string;
  push_token: string | null;
  email: string | null;
  preferred_genres: string[];
  upvoted_story_ids: string[];
  platform: string | null;
  app_version: string | null;
  created_at: string;
};

export type WaitlistUpsertInput = {
  device_id: string;
  push_token?: string | null;
  email?: string | null;
  preferred_genres?: string[];
  upvoted_story_ids?: string[];
  platform?: string | null;
  app_version?: string | null;
};

export function isVideoStoriesStatus(value: unknown): value is VideoStoriesStatus {
  return value === 'coming_soon' || value === 'beta' || value === 'live';
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
