import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';

import pg from 'pg';

import type { WaitlistRecord, WaitlistUpsertInput } from './types.js';

const memory = new Map<string, WaitlistRecord>();

const MIGRATIONS_DIR = new URL('../migrations/', import.meta.url);
const MIGRATION_LOCK_ID = 7_301_995;

let pool: pg.Pool | null = null;

function databaseUrl(): string | null {
  const url = process.env.DATABASE_URL?.trim();
  return url ? url : null;
}

function getPool(): pg.Pool | null {
  const url = databaseUrl();
  if (!url) {
    return null;
  }
  if (!pool) {
    // Railway's private network (*.railway.internal) is plain TCP; the public proxy needs TLS.
    const useSsl = process.env.DATABASE_SSL === 'true';
    pool = new pg.Pool({
      connectionString: url,
      max: 5,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    });
  }
  return pool;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function normalizeRecord(row: Record<string, unknown>): WaitlistRecord {
  const createdAt = row.created_at;
  return {
    id: typeof row.id === 'string' ? row.id : randomUUID(),
    device_id: String(row.device_id ?? ''),
    push_token: typeof row.push_token === 'string' ? row.push_token : null,
    email: typeof row.email === 'string' ? row.email : null,
    preferred_genres: asStringArray(row.preferred_genres),
    upvoted_story_ids: asStringArray(row.upvoted_story_ids),
    platform: typeof row.platform === 'string' ? row.platform : null,
    app_version: typeof row.app_version === 'string' ? row.app_version : null,
    created_at:
      createdAt instanceof Date
        ? createdAt.toISOString()
        : typeof createdAt === 'string'
          ? createdAt
          : new Date().toISOString(),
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

export function persistenceMode(): 'postgres' | 'memory' {
  return databaseUrl() ? 'postgres' : 'memory';
}

/** Applies each pending `migrations/*.sql` file once, in filename order, each in its own transaction. */
export async function migrate(): Promise<string[]> {
  const db = getPool();
  if (!db) {
    return [];
  }

  const files = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith('.sql')).sort();
  const client = await db.connect();
  const applied: string[] = [];
  try {
    // Serializes concurrent runners (e.g. overlapping deploys) on the same database.
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_ID]);
    await client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name TEXT PRIMARY KEY,
         applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`,
    );
    const done = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
    const doneNames = new Set(done.rows.map((row) => row.name));

    for (const name of files) {
      if (doneNames.has(name)) {
        continue;
      }
      const sql = await readFile(new URL(name, MIGRATIONS_DIR), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${name} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      applied.push(name);
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_ID]).catch(() => undefined);
    client.release();
  }
  return applied;
}

export type NarrationCue = { text: string; start: number; end: number };

export type NarrationSummary = {
  story_id: string;
  script_hash: string;
  voice: string;
  duration_seconds: number;
  subtitles: NarrationCue[];
};

export type NarrationInput = NarrationSummary & { audio: Buffer };

export async function listNarrations(): Promise<NarrationSummary[]> {
  const db = getPool();
  if (!db) {
    return [];
  }
  const result = await db.query<NarrationSummary>(
    'SELECT story_id, script_hash, voice, duration_seconds, subtitles FROM story_narrations ORDER BY story_id',
  );
  return result.rows;
}

export async function getNarrationAudio(storyId: string): Promise<{ audio: Buffer; script_hash: string } | null> {
  const db = getPool();
  if (!db) {
    return null;
  }
  const result = await db.query<{ audio: Buffer; script_hash: string }>(
    'SELECT audio, script_hash FROM story_narrations WHERE story_id = $1',
    [storyId],
  );
  return result.rows[0] ?? null;
}

export async function saveNarration(input: NarrationInput): Promise<void> {
  const db = getPool();
  if (!db) {
    return;
  }
  await db.query(
    `INSERT INTO story_narrations (story_id, script_hash, voice, audio, duration_seconds, subtitles)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (story_id) DO UPDATE SET
       script_hash = EXCLUDED.script_hash,
       voice = EXCLUDED.voice,
       audio = EXCLUDED.audio,
       duration_seconds = EXCLUDED.duration_seconds,
       subtitles = EXCLUDED.subtitles,
       created_at = NOW()`,
    [input.story_id, input.script_hash, input.voice, input.audio, input.duration_seconds, JSON.stringify(input.subtitles)],
  );
}

/**
 * Runs `task` only if no other API instance holds advisory lock `lockId`, so
 * replicas or overlapping deploys never run the same worker twice.
 */
export async function withAdvisoryLock(lockId: number, task: () => Promise<void>): Promise<boolean> {
  const db = getPool();
  if (!db) {
    return false;
  }
  const client = await db.connect();
  try {
    const locked = await client.query<{ locked: boolean }>('SELECT pg_try_advisory_lock($1) AS locked', [lockId]);
    if (!locked.rows[0]?.locked) {
      return false;
    }
    try {
      await task();
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [lockId]).catch(() => undefined);
    }
    return true;
  } finally {
    client.release();
  }
}

// ---- Episodes ---------------------------------------------------------------

export type EpisodeBeat = { mood: string; text: string };

export type EpisodeSummary = {
  episode_number: number;
  title: string;
  voice_engine: 'edge' | 'gemini';
  voice: string;
  duration_seconds: number;
  subtitles: NarrationCue[];
  version: string;
};

export async function listEpisodes(storyId: string): Promise<EpisodeSummary[]> {
  const db = getPool();
  if (!db) {
    return [];
  }
  const result = await db.query<EpisodeSummary>(
    `SELECT episode_number, title, voice_engine, voice, duration_seconds, subtitles,
            voice_engine || '-' || (EXTRACT(EPOCH FROM updated_at)::bigint)::text AS version
       FROM story_episodes WHERE story_id = $1 ORDER BY episode_number`,
    [storyId],
  );
  return result.rows;
}

export async function getPriorEpisodes(
  storyId: string,
): Promise<{ number: number; title: string; summary: string; beats: EpisodeBeat[] }[]> {
  const db = getPool();
  if (!db) {
    return [];
  }
  const result = await db.query<{ number: number; title: string; summary: string; beats: EpisodeBeat[] }>(
    'SELECT episode_number AS number, title, summary, beats FROM story_episodes WHERE story_id = $1 ORDER BY episode_number',
    [storyId],
  );
  return result.rows;
}

export async function getEpisodeAudio(storyId: string, episode: number): Promise<Buffer | null> {
  const db = getPool();
  if (!db) {
    return null;
  }
  const result = await db.query<{ audio: Buffer }>(
    'SELECT audio FROM story_episodes WHERE story_id = $1 AND episode_number = $2',
    [storyId, episode],
  );
  return result.rows[0]?.audio ?? null;
}

export type EpisodeInput = {
  story_id: string;
  episode_number: number;
  title: string;
  summary: string;
  beats: EpisodeBeat[];
  voice_engine: 'edge' | 'gemini';
  voice: string;
  audio: Buffer;
  duration_seconds: number;
  subtitles: NarrationCue[];
  voice_version: number;
};

export async function saveEpisode(input: EpisodeInput): Promise<void> {
  const db = getPool();
  if (!db) {
    return;
  }
  await db.query(
    `INSERT INTO story_episodes
       (story_id, episode_number, title, summary, beats, voice_engine, voice, audio, duration_seconds, subtitles, voice_version)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (story_id, episode_number) DO NOTHING`,
    [
      input.story_id,
      input.episode_number,
      input.title,
      input.summary,
      JSON.stringify(input.beats),
      input.voice_engine,
      input.voice,
      input.audio,
      input.duration_seconds,
      JSON.stringify(input.subtitles),
      input.voice_version,
    ],
  );
}

/** Episodes voiced with an older narration style, earliest episodes first. */
export async function episodesNeedingRevoice(
  voiceVersion: number,
  limit: number,
): Promise<{ story_id: string; episode_number: number; beats: EpisodeBeat[] }[]> {
  const db = getPool();
  if (!db) {
    return [];
  }
  const result = await db.query<{ story_id: string; episode_number: number; beats: EpisodeBeat[] }>(
    `SELECT story_id, episode_number, beats FROM story_episodes
      WHERE voice_version < $1 ORDER BY episode_number, story_id LIMIT $2`,
    [voiceVersion, limit],
  );
  return result.rows;
}

export async function revoiceEpisode(input: {
  story_id: string;
  episode_number: number;
  voice: string;
  audio: Buffer;
  duration_seconds: number;
  subtitles: NarrationCue[];
  voice_version: number;
}): Promise<void> {
  const db = getPool();
  if (!db) {
    return;
  }
  await db.query(
    `UPDATE story_episodes
        SET voice = $3, audio = $4, duration_seconds = $5, subtitles = $6, voice_version = $7, updated_at = NOW()
      WHERE story_id = $1 AND episode_number = $2`,
    [
      input.story_id,
      input.episode_number,
      input.voice,
      input.audio,
      input.duration_seconds,
      JSON.stringify(input.subtitles),
      input.voice_version,
    ],
  );
}

export async function getDemand(storyId: string): Promise<number> {
  const db = getPool();
  if (!db) {
    return 1;
  }
  const result = await db.query<{ wanted_through: number }>(
    'SELECT wanted_through FROM story_episode_demand WHERE story_id = $1',
    [storyId],
  );
  return result.rows[0]?.wanted_through ?? 1;
}

/** Raises how far a story should be written; `listener` marks episodes someone is about to play. */
export async function raiseDemand(storyId: string, through: number, listener = false): Promise<number> {
  const db = getPool();
  if (!db) {
    return 1;
  }
  const result = await db.query<{ wanted_through: number }>(
    `INSERT INTO story_episode_demand (story_id, wanted_through, listener_through, listener_requested_at)
     VALUES ($1, $2, CASE WHEN $3 THEN $2 ELSE 0 END, CASE WHEN $3 THEN NOW() END)
     ON CONFLICT (story_id) DO UPDATE SET
       wanted_through = GREATEST(story_episode_demand.wanted_through, EXCLUDED.wanted_through),
       requested_at = NOW(),
       listener_through = GREATEST(story_episode_demand.listener_through, EXCLUDED.listener_through),
       listener_requested_at = COALESCE(EXCLUDED.listener_requested_at, story_episode_demand.listener_requested_at)
     RETURNING wanted_through`,
    [storyId, through, listener],
  );
  return result.rows[0]?.wanted_through ?? through;
}

/** Number of generated episodes (2 and later) per story. */
export async function episodeCounts(): Promise<Map<string, number>> {
  const db = getPool();
  if (!db) {
    return new Map();
  }
  const result = await db.query<{ story_id: string; count: number }>(
    'SELECT story_id, COUNT(*)::int AS count FROM story_episodes GROUP BY story_id',
  );
  return new Map(result.rows.map((row) => [row.story_id, row.count]));
}

// ---- Banners ----------------------------------------------------------------

export type BannerSummary = { story_id: string; version: number };

export async function listBanners(): Promise<BannerSummary[]> {
  const db = getPool();
  if (!db) {
    return [];
  }
  const result = await db.query<BannerSummary>(
    'SELECT story_id, FLOOR(EXTRACT(EPOCH FROM created_at))::bigint::int AS version FROM story_banners ORDER BY story_id',
  );
  return result.rows;
}

export async function getBannerImage(storyId: string): Promise<{ image: Buffer; mime_type: string } | null> {
  const db = getPool();
  if (!db) {
    return null;
  }
  const result = await db.query<{ image: Buffer; mime_type: string }>(
    'SELECT image, mime_type FROM story_banners WHERE story_id = $1',
    [storyId],
  );
  return result.rows[0] ?? null;
}

export async function saveBanner(storyId: string, image: Buffer, mimeType: string, model: string): Promise<void> {
  const db = getPool();
  if (!db) {
    return;
  }
  await db.query(
    `INSERT INTO story_banners (story_id, image, mime_type, model) VALUES ($1, $2, $3, $4)
     ON CONFLICT (story_id) DO UPDATE SET image = EXCLUDED.image, mime_type = EXCLUDED.mime_type,
       model = EXCLUDED.model, created_at = NOW()`,
    [storyId, image, mimeType, model],
  );
}

/** Banners created on today's calendar day in `timeZone`. */
export async function bannersCreatedToday(timeZone: string): Promise<number> {
  const db = getPool();
  if (!db) {
    return 0;
  }
  const result = await db.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM story_banners
      WHERE (created_at AT TIME ZONE $1)::date = (NOW() AT TIME ZONE $1)::date`,
    [timeZone],
  );
  return result.rows[0]?.count ?? 0;
}

// ---- Plays ------------------------------------------------------------------

export async function recordPlay(storyId: string, episode: number, deviceId: string | null): Promise<void> {
  const db = getPool();
  if (!db) {
    return;
  }
  await db.query('INSERT INTO story_plays (story_id, episode_number, device_id) VALUES ($1, $2, $3)', [
    storyId,
    episode,
    deviceId,
  ]);
}

/** Deletes listening activity older than `days` days (the privacy policy promises 12 months). */
export async function purgeOldPlays(days: number): Promise<number> {
  const db = getPool();
  if (!db) {
    return 0;
  }
  const result = await db.query('DELETE FROM story_plays WHERE played_at < NOW() - make_interval(days => $1)', [days]);
  return result.rowCount ?? 0;
}

/** Stories ranked by distinct listeners over the last `days` days. */
export async function hotStories(days: number, limit: number): Promise<{ story_id: string; listeners: number }[]> {
  const db = getPool();
  if (!db) {
    return [];
  }
  const result = await db.query<{ story_id: string; listeners: number }>(
    `SELECT story_id, COUNT(DISTINCT COALESCE(device_id, id::text))::int AS listeners
       FROM story_plays
      WHERE played_at > NOW() - make_interval(days => $1)
      GROUP BY story_id
      ORDER BY listeners DESC, MAX(played_at) DESC
      LIMIT $2`,
    [days, limit],
  );
  return result.rows;
}

// ---- Generated stories and scheduler state ----------------------------------

export type GeneratedStoryRow = {
  id: string;
  title: string;
  genre: string;
  language: string;
  synopsis: string;
  episode_count: number;
  voices: { edge: { voice: string; rate: string; pitch: string }; gemini: string };
  episode1: { hash: string; beats: EpisodeBeat[] };
  created_at: string;
};

export async function listGeneratedStories(): Promise<GeneratedStoryRow[]> {
  const db = getPool();
  if (!db) {
    return [];
  }
  const result = await db.query<GeneratedStoryRow>('SELECT * FROM generated_stories ORDER BY created_at');
  return result.rows;
}

export async function saveGeneratedStory(story: Omit<GeneratedStoryRow, 'created_at'>): Promise<void> {
  const db = getPool();
  if (!db) {
    return;
  }
  await db.query(
    `INSERT INTO generated_stories (id, title, genre, language, synopsis, episode_count, voices, episode1)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      story.id,
      story.title,
      story.genre,
      story.language,
      story.synopsis,
      story.episode_count,
      JSON.stringify(story.voices),
      JSON.stringify(story.episode1),
    ],
  );
}

export type SchedulerState = { last_run_on: string | null; story_id: string | null };

export async function getSchedulerState(job: string): Promise<SchedulerState> {
  const db = getPool();
  if (!db) {
    return { last_run_on: null, story_id: null };
  }
  const result = await db.query<SchedulerState>(
    "SELECT to_char(last_run_on, 'YYYY-MM-DD') AS last_run_on, story_id FROM scheduler_state WHERE job = $1",
    [job],
  );
  return result.rows[0] ?? { last_run_on: null, story_id: null };
}

export async function setSchedulerState(job: string, lastRunOn: string, storyId: string): Promise<void> {
  const db = getPool();
  if (!db) {
    return;
  }
  await db.query(
    `INSERT INTO scheduler_state (job, last_run_on, story_id) VALUES ($1, $2, $3)
     ON CONFLICT (job) DO UPDATE SET last_run_on = EXCLUDED.last_run_on, story_id = EXCLUDED.story_id, updated_at = NOW()`,
    [job, lastRunOn, storyId],
  );
}

/** Stories whose demand is ahead of their generated episodes: listener requests first, then oldest request. */
export type PendingEpisode = {
  story_id: string;
  next_episode: number;
  wanted_through: number;
  /** True when a listener is about to play it, false for background completion. */
  listener: boolean;
};

export async function storiesNeedingEpisodes(): Promise<PendingEpisode[]> {
  const db = getPool();
  if (!db) {
    return [];
  }
  const result = await db.query<PendingEpisode>(
    `SELECT d.story_id, COALESCE(MAX(e.episode_number), 1) + 1 AS next_episode, d.wanted_through,
            COALESCE(MAX(e.episode_number), 1) < d.listener_through AS listener
       FROM story_episode_demand d
       LEFT JOIN story_episodes e ON e.story_id = d.story_id
      GROUP BY d.story_id, d.wanted_through, d.requested_at, d.listener_through, d.listener_requested_at
     HAVING COALESCE(MAX(e.episode_number), 1) < d.wanted_through
      -- Episodes listeners are about to play come first, those closest to running
      -- out leading (listener_through is two past the episode being played), then
      -- background completion of whole stories.
      ORDER BY (COALESCE(MAX(e.episode_number), 1) < d.listener_through) DESC,
               CASE WHEN COALESCE(MAX(e.episode_number), 1) < d.listener_through
                    THEN COALESCE(MAX(e.episode_number), 1) - d.listener_through END,
               d.listener_requested_at,
               d.requested_at`,
  );
  return result.rows;
}

export async function closeStore(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

export async function getWaitlistByDevice(deviceId: string): Promise<WaitlistRecord | null> {
  const db = getPool();
  if (!db) {
    return memory.get(deviceId) ?? null;
  }

  const result = await db.query('SELECT * FROM video_waitlist WHERE device_id = $1 LIMIT 1', [deviceId]);
  const first = result.rows[0] as Record<string, unknown> | undefined;
  return first ? normalizeRecord(first) : null;
}

export async function upsertWaitlist(input: WaitlistUpsertInput): Promise<WaitlistRecord> {
  const existing = await getWaitlistByDevice(input.device_id);
  const merged = mergeRecord(existing ?? undefined, input);
  const db = getPool();

  if (!db) {
    memory.set(input.device_id, merged);
    return merged;
  }

  const result = await db.query(
    `INSERT INTO video_waitlist
       (device_id, push_token, email, preferred_genres, upvoted_story_ids, platform, app_version)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (device_id) DO UPDATE SET
       push_token = EXCLUDED.push_token,
       email = EXCLUDED.email,
       preferred_genres = EXCLUDED.preferred_genres,
       upvoted_story_ids = EXCLUDED.upvoted_story_ids,
       platform = EXCLUDED.platform,
       app_version = EXCLUDED.app_version
     RETURNING *`,
    [
      merged.device_id,
      merged.push_token,
      merged.email,
      merged.preferred_genres,
      merged.upvoted_story_ids,
      merged.platform,
      merged.app_version,
    ],
  );

  const first = result.rows[0] as Record<string, unknown> | undefined;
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
