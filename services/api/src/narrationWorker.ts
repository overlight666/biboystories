import { readFile } from 'node:fs/promises';

import { Mp3Encoder } from '@breezystack/lamejs';

import {
  listNarrations,
  persistenceMode,
  saveNarration,
  withNarrationWorkerLock,
  type NarrationCue,
} from './store.js';

/**
 * Background job that performs story narration with Gemini TTS and stores it in
 * Postgres. It works through stories whose exported script (data/narration-jobs.json,
 * written by apps/mobile/scripts/export-narration-jobs.ts) has no matching
 * narration yet, and pauses until the quota resets when the daily limit is hit.
 */

type NarrationJob = {
  id: string;
  voice: string;
  hash: string;
  beats: { text: string; style: string; pause_after_ms: number; lines: string[] }[];
};

const JOBS_FILE = new URL('../data/narration-jobs.json', import.meta.url);
const SAMPLE_RATE = 24000;
const MODEL = process.env.GEMINI_TTS_MODEL ?? 'gemini-3.8-flash-tts';
const INTERVAL_MS = Number(process.env.NARRATION_WORKER_INTERVAL_MINUTES ?? 60) * 60_000;
/** Free tier allows 3 requests per minute. */
const REQUEST_SPACING_MS = 21_000;

let jobs: NarrationJob[] = [];
let pausedUntil: Date | null = null;
let running = false;
let lastError: string | null = null;

class DailyQuotaError extends Error {
  constructor(readonly retryAt: Date) {
    super('Gemini daily quota exhausted');
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Parses Gemini's "retry in 18h3m31s" / "retry in 30s" hints. */
function retryDelayMs(message: string): number | null {
  const match = /retry in ((?:\d+h)?(?:\d+m)?(?:[\d.]+s)?)/i.exec(message);
  if (!match?.[1]) {
    return null;
  }
  const part = (unit: string) => Number(new RegExp(`([\\d.]+)${unit}`).exec(match[1]!)?.[1] ?? 0);
  return ((part('h') * 60 + part('m')) * 60 + part('s')) * 1000;
}

async function geminiTts(job: NarrationJob): Promise<Buffer> {
  const body = {
    model: MODEL,
    input: [
      {
        type: 'user_input',
        content: job.beats.map((beat) => ({
          type: 'text',
          text: `${beat.text} ${beat.pause_after_ms >= 750 ? '<long pause>' : '<short pause>'}`,
          annotations: [{ type: 'speech_metadata', style: beat.style }],
        })),
      },
    ],
    response_format: { type: 'audio', mime_type: 'audio/l16', sample_rate: SAMPLE_RATE },
    generation_config: { speech_config: [{ voice: job.voice }] },
  };

  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
      body: JSON.stringify(body),
    });
    if (response.ok) {
      const json = (await response.json()) as { steps?: { content?: { type?: string; data?: string }[] }[] };
      const audio = (json.steps ?? [])
        .flatMap((step) => step.content ?? [])
        .filter((part) => part.type === 'audio' && part.data)
        .pop();
      if (!audio?.data) {
        throw new Error('Gemini TTS returned no audio');
      }
      return Buffer.from(audio.data, 'base64');
    }

    const text = await response.text();
    const delay = retryDelayMs(text);
    if (response.status === 429 && /per day|daily/i.test(text)) {
      throw new DailyQuotaError(new Date(Date.now() + (delay ?? 6 * 60 * 60_000) + 60_000));
    }
    if ((response.status === 429 || response.status >= 500) && attempt < 6) {
      await sleep((delay ?? attempt * 10_000) + 2_000);
      continue;
    }
    throw new Error(`Gemini TTS ${response.status}: ${text.slice(0, 300)}`);
  }
}

function encodeMp3(pcm: Buffer): Buffer {
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2));
  const encoder = new Mp3Encoder(1, SAMPLE_RATE, 64);
  // lamejs returns Int8Array views despite its typings.
  const toBuffer = (data: ArrayBufferView) => Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const chunks: Buffer[] = [];
  for (let i = 0; i < samples.length; i += 1152) {
    chunks.push(toBuffer(encoder.encodeBuffer(samples.subarray(i, i + 1152))));
  }
  chunks.push(toBuffer(encoder.flush()));
  return Buffer.concat(chunks);
}

/** Seconds where speech starts and ends in 16-bit PCM. */
function speechBounds(pcm: Buffer): { start: number; end: number } {
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2));
  const threshold = 600;
  let first = 0;
  while (first < samples.length && Math.abs(samples[first]!) < threshold) first += 1;
  let last = samples.length - 1;
  while (last > first && Math.abs(samples[last]!) < threshold) last -= 1;
  return { start: first / SAMPLE_RATE, end: (last + 1) / SAMPLE_RATE };
}

/**
 * Gemini returns one clip per story, so subtitle lines are spread across the
 * spoken span by character count, with each beat's trailing pause weighted in.
 */
function subtitleCues(job: NarrationJob, pcm: Buffer, totalSeconds: number): NarrationCue[] {
  const { start, end } = speechBounds(pcm);
  const lines = job.beats.flatMap((beat) =>
    beat.lines.map((text, index) => ({
      text,
      gap: index === beat.lines.length - 1 ? beat.pause_after_ms / 1000 : 0.15,
    })),
  );
  const totalGap = lines.reduce((sum, line) => sum + line.gap, 0);
  const totalChars = lines.reduce((sum, line) => sum + line.text.length, 0) || 1;
  const perChar = Math.max(0, end - start - totalGap) / totalChars;
  const round = (value: number) => Math.round(value * 100) / 100;
  let at = start;
  const cues = lines.map((line) => {
    const cueStart = at;
    at += line.text.length * perChar;
    const cue = { text: line.text, start: round(cueStart), end: round(at) };
    at += line.gap;
    return cue;
  });
  const last = cues[cues.length - 1];
  if (last) {
    last.end = round(totalSeconds);
  }
  return cues;
}

async function narrate(job: NarrationJob): Promise<void> {
  const speech = await geminiTts(job);
  const pcm = Buffer.concat([speech, Buffer.alloc(Math.round(0.4 * SAMPLE_RATE) * 2)]);
  const seconds = pcm.length / 2 / SAMPLE_RATE;
  await saveNarration({
    story_id: job.id,
    script_hash: job.hash,
    voice: job.voice,
    audio: encodeMp3(pcm),
    duration_seconds: seconds,
    subtitles: subtitleCues(job, speech, seconds),
  });
}

async function pendingJobs(): Promise<NarrationJob[]> {
  const done = new Map((await listNarrations()).map((row) => [row.story_id, row.script_hash]));
  return jobs.filter((job) => done.get(job.id) !== job.hash);
}

async function tick(): Promise<void> {
  if (running || (pausedUntil && pausedUntil > new Date())) {
    return;
  }
  running = true;
  try {
    const ran = await withNarrationWorkerLock(async () => {
      const pending = await pendingJobs();
      if (pending.length === 0) {
        return;
      }
      console.log(`narration worker: ${pending.length} stories pending`);
      for (const [index, job] of pending.entries()) {
        if (index > 0) {
          await sleep(REQUEST_SPACING_MS);
        }
        try {
          await narrate(job);
          lastError = null;
          console.log(`narration worker: narrated ${job.id} (${job.voice})`);
        } catch (error) {
          if (error instanceof DailyQuotaError) {
            pausedUntil = error.retryAt;
            console.log(`narration worker: daily quota reached, resuming after ${pausedUntil.toISOString()}`);
            return;
          }
          lastError = error instanceof Error ? error.message : String(error);
          console.error(`narration worker: ${job.id} failed`, lastError);
        }
      }
    });
    if (!ran) {
      console.log('narration worker: another instance holds the lock, skipping');
    }
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    console.error('narration worker: tick failed', lastError);
  } finally {
    running = false;
  }
}

export function narrationJobCount(): number {
  return jobs.length;
}

export function narrationWorkerStatus(): { enabled: boolean; paused_until: string | null; last_error: string | null } {
  return {
    enabled: Boolean(process.env.GEMINI_API_KEY) && persistenceMode() === 'postgres',
    paused_until: pausedUntil?.toISOString() ?? null,
    last_error: lastError,
  };
}

export async function startNarrationWorker(): Promise<void> {
  jobs = (JSON.parse(await readFile(JOBS_FILE, 'utf8')) as { stories: NarrationJob[] }).stories;
  if (!process.env.GEMINI_API_KEY || persistenceMode() !== 'postgres') {
    console.log('narration worker: disabled (needs GEMINI_API_KEY and DATABASE_URL)');
    return;
  }
  console.log(`narration worker: ${jobs.length} jobs loaded, checking every ${INTERVAL_MS / 60_000} min`);
  setTimeout(() => void tick(), 10_000).unref();
  setInterval(() => void tick(), INTERVAL_MS).unref();
}
