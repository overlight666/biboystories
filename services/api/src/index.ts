import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import {
  closeStore,
  getWaitlistByDevice,
  migrate,
  persistenceMode,
  unsubscribeWaitlist,
  upsertWaitlist,
} from './store.js';
import {
  isNonEmptyString,
  isVideoStoriesStatus,
  type VideoStoriesStatus,
  type WaitlistUpsertInput,
} from './types.js';

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? '*';

function currentStatus(): VideoStoriesStatus {
  const raw = process.env.VIDEO_STORIES_STATUS ?? 'coming_soon';
  return isVideoStoriesStatus(raw) ? raw : 'coming_soon';
}

const MAX_BODY_BYTES = 16 * 1024;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': CORS_ORIGIN,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-device-id',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  };
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...corsHeaders(),
  });
  res.end(payload);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, 'payload_too_large');
    }
    chunks.push(buffer);
  }
  if (chunks.length === 0) {
    return {};
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (raw.length === 0) {
    return {};
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new HttpError(400, 'invalid_json');
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function optionalString(value: unknown): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  return typeof value === 'string' ? value : undefined;
}

function optionalStringArray(value: unknown): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    return undefined;
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function parseUpsert(body: unknown): WaitlistUpsertInput | { error: string } {
  const record = asRecord(body);
  if (!isNonEmptyString(record.device_id) || record.device_id.trim().length < 8) {
    return { error: 'device_id is required' };
  }

  return {
    device_id: record.device_id.trim(),
    push_token: optionalString(record.push_token),
    email: optionalString(record.email),
    preferred_genres: optionalStringArray(record.preferred_genres),
    upvoted_story_ids: optionalStringArray(record.upvoted_story_ids),
    platform: optionalString(record.platform),
    app_version: optionalString(record.app_version),
  };
}

function deviceIdFrom(req: IncomingMessage, url: URL, body?: Record<string, unknown>): string | null {
  const header = req.headers['x-device-id'];
  if (typeof header === 'string' && header.trim().length >= 8) {
    return header.trim();
  }
  const query = url.searchParams.get('device_id');
  if (query && query.trim().length >= 8) {
    return query.trim();
  }
  if (body && isNonEmptyString(body.device_id) && body.device_id.trim().length >= 8) {
    return body.device_id.trim();
  }
  return null;
}

const server = createServer(async (req, res) => {
  try {
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (method === 'OPTIONS') {
      res.writeHead(204, corsHeaders());
      res.end();
      return;
    }

    if (method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'biboystories-api',
        persistence: persistenceMode(),
      });
      return;
    }

    if (method === 'GET' && url.pathname === '/config') {
      const status = currentStatus();
      sendJson(res, 200, {
        video_stories_status: status,
        banner_visible: status !== 'live',
        soon_badge: status === 'coming_soon' || status === 'beta',
      });
      return;
    }

    if (method === 'POST' && url.pathname === '/waitlist/upsert') {
      const parsed = parseUpsert(await readJson(req));
      if ('error' in parsed) {
        sendJson(res, 400, parsed);
        return;
      }
      const saved = await upsertWaitlist(parsed);
      sendJson(res, 200, { record: saved });
      return;
    }

    if (method === 'GET' && url.pathname === '/waitlist/me') {
      const deviceId = deviceIdFrom(req, url);
      if (!deviceId) {
        sendJson(res, 400, { error: 'device_id is required' });
        return;
      }
      const record = await getWaitlistByDevice(deviceId);
      sendJson(res, 200, { record });
      return;
    }

    if (method === 'POST' && url.pathname === '/waitlist/unsubscribe') {
      const body = asRecord(await readJson(req));
      const deviceId = deviceIdFrom(req, url, body);
      if (!deviceId) {
        sendJson(res, 400, { error: 'device_id is required' });
        return;
      }
      const record = await unsubscribeWaitlist(deviceId);
      sendJson(res, 200, { record, unsubscribed: true });
      return;
    }

    sendJson(res, 404, { error: 'not_found' });
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(res, error.status, { error: error.message });
      return;
    }
    console.error('biboystories-api request failed', error);
    sendJson(res, 500, { error: 'internal_error' });
  }
});

async function start(): Promise<void> {
  await migrate();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`biboystories-api listening on ${PORT} (${persistenceMode()} persistence)`);
  });
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close();
    void closeStore().finally(() => process.exit(0));
  });
}

start().catch((error: unknown) => {
  console.error('biboystories-api failed to start', error);
  process.exit(1);
});
