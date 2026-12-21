import { randomUUID } from 'node:crypto';

import type { WaitlistRecord, WaitlistUpsertInput } from './types.js';

const memory = new Map<string, WaitlistRecord>();

function supabaseConfig(): { url: string; serviceRoleKey: string } | null {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    return null;
  }
  return { url, serviceRoleKey };
}

function restHeaders(serviceRoleKey: string, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function normalizeRecord(row: Record<string, unknown>): WaitlistRecord {
  return {
    id: typeof row.id === 'string' ? row.id : randomUUID(),
    device_id: String(row.device_id ?? ''),
    push_token: typeof row.push_token === 'string' ? row.push_token : null,
    email: typeof row.email === 'string' ? row.email : null,
    preferred_genres: asStringArray(row.preferred_genres),
    upvoted_story_ids: asStringArray(row.upvoted_story_ids),
    platform: typeof row.platform === 'string' ? row.platform : null,
    app_version: typeof row.app_version === 'string' ? row.app_version : null,
    created_at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function mergeRecord(existing: WaitlistRecord | undefined, input: WaitlistUpsertInput): WaitlistRecord {
  return {
    id: existing?.id ?? randomUUID(),
    device_id: input.device_id,
    push_token: input.push_token !== undefined ? input.push_token : (existing?.push_token ?? null),
    email: input.email !== undefined ? input.email : (existing?.email ?? null),
    preferred_genres: input.preferred_genres ?? existing?.preferred_genres ?? [],
    upvoted_story_ids: input.upvoted_story_ids ?? existing?.upvoted_story_ids ?? [],
    platform: input.platform !== undefined ? input.platform : (existing?.platform ?? null),
    app_version: input.app_version !== undefined ? input.app_version : (existing?.app_version ?? null),
    created_at: existing?.created_at ?? new Date().toISOString(),
  };
}

async function supabaseFetch(path: string, init: RequestInit): Promise<Response> {
  const config = supabaseConfig();
  if (!config) {
    throw new Error('Supabase is not configured');
  }
  return fetch(`${config.url}${path}`, {
    ...init,
    headers: {
      ...restHeaders(config.serviceRoleKey),
      ...(init.headers ?? {}),
    },
  });
}

export function persistenceMode(): 'supabase' | 'memory' {
  return supabaseConfig() ? 'supabase' : 'memory';
}

export async function getWaitlistByDevice(deviceId: string): Promise<WaitlistRecord | null> {
  const config = supabaseConfig();
  if (!config) {
    return memory.get(deviceId) ?? null;
  }

  const response = await supabaseFetch(
    `/rest/v1/video_waitlist?device_id=eq.${encodeURIComponent(deviceId)}&select=*`,
    { method: 'GET' },
  );
  if (!response.ok) {
    throw new Error(`Supabase read failed (${response.status})`);
  }
  const rows = (await response.json()) as Record<string, unknown>[];
  const first = rows[0];
  return first ? normalizeRecord(first) : null;
}

export async function upsertWaitlist(input: WaitlistUpsertInput): Promise<WaitlistRecord> {
  const existing = await getWaitlistByDevice(input.device_id);
  const merged = mergeRecord(existing ?? undefined, input);
  const config = supabaseConfig();

  if (!config) {
    memory.set(input.device_id, merged);
    return merged;
  }

  const response = await supabaseFetch('/rest/v1/video_waitlist?on_conflict=device_id', {
    method: 'POST',
    headers: {
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify({
      device_id: merged.device_id,
      push_token: merged.push_token,
      email: merged.email,
      preferred_genres: merged.preferred_genres,
      upvoted_story_ids: merged.upvoted_story_ids,
      platform: merged.platform,
      app_version: merged.app_version,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Supabase upsert failed (${response.status}): ${detail}`);
  }

  const rows = (await response.json()) as Record<string, unknown>[];
  const first = rows[0];
  return first ? normalizeRecord(first) : merged;
}

export async function unsubscribeWaitlist(deviceId: string): Promise<WaitlistRecord | null> {
  const existing = await getWaitlistByDevice(deviceId);
  if (!existing) {
    return null;
  }

  return upsertWaitlist({
    device_id: deviceId,
    push_token: null,
    email: null,
    preferred_genres: existing.preferred_genres,
    upvoted_story_ids: existing.upvoted_story_ids,
    platform: existing.platform,
    app_version: existing.app_version,
  });
}
