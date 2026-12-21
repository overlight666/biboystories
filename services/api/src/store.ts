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
