import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { catalogStories, getCatalogStory, loadCatalog } from './catalog.js';
import {
  closeStore,
  getBannerImage,
  getDemand,
  getEpisodeAudio,
  getNarrationAudio,
  getWaitlistByDevice,
  hotStories,
  listBanners,
  listGeneratedStories,
  listEpisodes,
  listNarrations,
  persistenceMode,
  raiseDemand,
  recordPlay,
  unsubscribeWaitlist,
  upsertWaitlist,
} from './store.js';
import {
  isNonEmptyString,
  isVideoStoriesStatus,
  type VideoStoriesStatus,
  type WaitlistUpsertInput,
} from './types.js';
import { loadGeneratedStories, nudgeEpisodeWorker, startWorkers, workerStatus } from './workers.js';

/** Listeners can queue at most this many episodes beyond the newest one already generated. */
const MAX_EPISODES_AHEAD = 3;
/** The "Hot" row ranks stories by distinct listeners over this many days. */
const HOT_WINDOW_DAYS = 7;

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? '*';

function currentStatus(): VideoStoriesStatus {
  const raw = process.env.VIDEO_STORIES_STATUS ?? 'coming_soon';
  return isVideoStoriesStatus(raw) ? raw : 'coming_soon';
}

const MAX_BODY_BYTES = 16 * 1024;

const PRIVACY_FILE = new URL('../public/privacy.html', import.meta.url);
const PRIVACY_CONTACT_EMAIL = process.env.PRIVACY_CONTACT_EMAIL ?? 'herbert.a@proprly.tech';
const PRIVACY_UPDATED = process.env.PRIVACY_POLICY_UPDATED ?? 'December 24, 2026';
let privacyPage: string | undefined;

async function renderPrivacyPage(): Promise<string> {
  privacyPage ??= (await readFile(PRIVACY_FILE, 'utf8'))
    .replaceAll('{{CONTACT_EMAIL}}', PRIVACY_CONTACT_EMAIL)
    .replaceAll('{{UPDATED}}', PRIVACY_UPDATED);
  return privacyPage;
}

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
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-device-id, Range',
    'Access-Control-Allow-Methods': 'GET,HEAD,POST,OPTIONS',
    'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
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

/** Serves MP3 bytes with HTTP range support, which iOS AVPlayer requires for streaming. */
function sendAudio(req: IncomingMessage, res: ServerResponse, audio: Buffer, headOnly: boolean): void {
  const headers: Record<string, string | number> = {
    'Content-Type': 'audio/mpeg',
    'Accept-Ranges': 'bytes',
    // URLs carry the script hash, so a given URL's bytes never change.
    'Cache-Control': 'public, max-age=31536000, immutable',
    ...corsHeaders(),
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    const size = audio.length;
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` });
      res.end();
      return;
    }
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    res.end(headOnly ? undefined : audio.subarray(start, end + 1));
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': audio.length });
  res.end(headOnly ? undefined : audio);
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

    if ((method === 'GET' || method === 'HEAD') && (url.pathname === '/privacy' || url.pathname === '/privacy-policy')) {
      const page = await renderPrivacyPage();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
      res.end(method === 'HEAD' ? undefined : page);
      return;
    }

    if (method === 'GET' && url.pathname === '/app-ads.txt') {
      // Lines from AdMob / AppLovin, separated by "\n" or ";" in the APP_ADS_TXT env var.
      const lines = (process.env.APP_ADS_TXT ?? '').split(/\\n|;|\n/).map((line) => line.trim()).filter(Boolean);
      res.writeHead(lines.length > 0 ? 200 : 404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(lines.length > 0 ? `${lines.join('\n')}\n` : 'not configured\n');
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

    if (method === 'GET' && url.pathname === '/narrations') {
      const rows = await listNarrations();
      sendJson(res, 200, {
        total: catalogStories().length,
        ready: rows.length,
        worker: workerStatus(),
        stories: rows.map((row) => ({
          story_id: row.story_id,
          voice: row.voice,
          duration_seconds: row.duration_seconds,
          subtitles: row.subtitles,
          audio_path: `/narrations/${encodeURIComponent(row.story_id)}/audio.mp3?v=${row.script_hash}`,
        })),
      });
      return;
    }

    const audioMatch = /^\/narrations\/([^/]+)\/audio\.mp3$/.exec(url.pathname);
    if ((method === 'GET' || method === 'HEAD') && audioMatch) {
      const narration = await getNarrationAudio(decodeURIComponent(audioMatch[1]!));
      if (!narration) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      sendAudio(req, res, narration.audio, method === 'HEAD');
      return;
    }

    if (method === 'GET' && url.pathname === '/stories') {
      // Stories created by the scheduler; bundled ones already ship in the app.
      const generated = await listGeneratedStories();
      sendJson(res, 200, {
        stories: generated.map((story) => ({
          id: story.id,
          title: story.title,
          genre: story.genre,
          language: story.language,
          synopsis: story.synopsis,
          episode_count: story.episode_count,
          created_at: story.created_at,
        })),
      });
      return;
    }

    if (method === 'GET' && url.pathname === '/stories/hot') {
      const rows = await hotStories(HOT_WINDOW_DAYS, 30);
      sendJson(res, 200, { window_days: HOT_WINDOW_DAYS, stories: rows });
      return;
    }

    if (method === 'GET' && url.pathname === '/stories/banners') {
      const banners = await listBanners();
      sendJson(res, 200, {
        banners: banners.map((banner) => ({
          story_id: banner.story_id,
          image_path: `/stories/${encodeURIComponent(banner.story_id)}/banner.jpg?v=${banner.version}`,
        })),
      });
      return;
    }

    const bannerMatch = /^\/stories\/([^/]+)\/banner\.jpg$/.exec(url.pathname);
    if ((method === 'GET' || method === 'HEAD') && bannerMatch) {
      const banner = await getBannerImage(decodeURIComponent(bannerMatch[1]!));
      if (!banner) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      res.writeHead(200, {
        'Content-Type': banner.mime_type,
        'Content-Length': banner.image.length,
        // URLs carry the banner version, so a given URL's bytes never change.
        'Cache-Control': 'public, max-age=31536000, immutable',
        ...corsHeaders(),
      });
      res.end(method === 'HEAD' ? undefined : banner.image);
      return;
    }

    const playMatch = /^\/stories\/([^/]+)\/plays$/.exec(url.pathname);
    if (method === 'POST' && playMatch) {
      const storyId = decodeURIComponent(playMatch[1]!);
      const episode = Number(asRecord(await readJson(req)).episode);
      const story = getCatalogStory(storyId);
      if (!story || !Number.isInteger(episode) || episode < 1 || episode > story.episode_count) {
        sendJson(res, 400, { error: 'unknown story or episode' });
        return;
      }
      await recordPlay(storyId, episode, deviceIdFrom(req, url));
      sendJson(res, 202, { ok: true });
      return;
    }

    const episodesMatch = /^\/stories\/([^/]+)\/episodes(\/request)?$/.exec(url.pathname);
    if (episodesMatch && (method === 'GET' || method === 'POST')) {
      const storyId = decodeURIComponent(episodesMatch[1]!);
      const story = getCatalogStory(storyId);
      if (!story) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      const isRequest = Boolean(episodesMatch[2]);
      if (isRequest !== (method === 'POST')) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      let episodes = await listEpisodes(storyId);
      let wantedThrough = await getDemand(storyId);
      if (isRequest) {
        const through = Number(asRecord(await readJson(req)).through);
        if (!Number.isInteger(through) || through < 2) {
          sendJson(res, 400, { error: 'through must be an integer of at least 2' });
          return;
        }
        const newest = episodes[episodes.length - 1]?.episode_number ?? 1;
        const capped = Math.min(through, story.episode_count, newest + MAX_EPISODES_AHEAD);
        if (capped > wantedThrough) {
          wantedThrough = await raiseDemand(storyId, capped);
          nudgeEpisodeWorker();
        }
        episodes = await listEpisodes(storyId);
      }
      sendJson(res, 200, {
        story_id: storyId,
        episode_count: story.episode_count,
        wanted_through: wantedThrough,
        generating: workerStatus().enabled && wantedThrough > (episodes[episodes.length - 1]?.episode_number ?? 1),
        episodes: episodes.map((episode) => ({
          episode_number: episode.episode_number,
          title: episode.title,
          voice_engine: episode.voice_engine,
          voice: episode.voice,
          duration_seconds: episode.duration_seconds,
          subtitles: episode.subtitles,
          audio_path: `/stories/${encodeURIComponent(storyId)}/episodes/${episode.episode_number}/audio.mp3?v=${episode.version}`,
        })),
      });
      return;
    }

    const episodeAudioMatch = /^\/stories\/([^/]+)\/episodes\/(\d+)\/audio\.mp3$/.exec(url.pathname);
    if ((method === 'GET' || method === 'HEAD') && episodeAudioMatch) {
      const audio = await getEpisodeAudio(decodeURIComponent(episodeAudioMatch[1]!), Number(episodeAudioMatch[2]));
      if (!audio) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      sendAudio(req, res, audio, method === 'HEAD');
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

await loadCatalog();
await loadGeneratedStories().catch((error: unknown) => {
  console.error('could not load generated stories', error);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`biboystories-api listening on ${PORT} (${persistenceMode()} persistence, ${catalogStories().length} stories)`);
  startWorkers();
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close();
    void closeStore().finally(() => process.exit(0));
  });
}
