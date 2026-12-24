import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

import { moodDelivery, splitSentences, stripVocalTags, type Beat, type CatalogStory, type MoodDelivery } from './catalog.js';
import type { NarrationCue } from './store.js';

/** Renders performed beats to MP3 plus subtitle cues with edge-tts. */

export type Rendered = { audio: Buffer; duration: number; subtitles: NarrationCue[] };

/** Bump when the narration style changes; the re-voice worker re-renders older audio. */
export const VOICE_VERSION = 2;

export class DailyQuotaError extends Error {
  constructor(readonly retryAt: Date) {
    super('Gemini daily quota exhausted');
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const execFileAsync = promisify(execFile);
const round = (value: number) => Math.round(value * 100) / 100;

/** Parses Gemini's "retry in 18h3m31s" / "retry in 30s" hints. */
export function retryDelayMs(message: string): number | null {
  const match = /retry in ((?:\d+h)?(?:\d+m)?(?:[\d.]+s)?)/i.exec(message);
  if (!match?.[1]) {
    return null;
  }
  const part = (unit: string) => Number(new RegExp(`([\\d.]+)${unit}`).exec(match[1]!)?.[1] ?? 0);
  return ((part('h') * 60 + part('m')) * 60 + part('s')) * 1000;
}

// ---- edge-tts ---------------------------------------------------------------

/** Silence for a `<long pause>` tag, in ms. */
const LONG_PAUSE_MS = 650;

const MPEG2_L3_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const MPEG2_SAMPLE_RATES = [22050, 24000, 16000];

type Mp3Clip = { bytes: Buffer; seconds: number; header: Buffer };

/** Strips ID3 tags and measures an MPEG-2 Layer III stream by walking its frames. */
function parseMp3(bytes: Buffer): Mp3Clip {
  let offset = 0;
  if (bytes.subarray(0, 3).toString('latin1') === 'ID3') {
    offset = 10 + (((bytes[6]! & 0x7f) << 21) | ((bytes[7]! & 0x7f) << 14) | ((bytes[8]! & 0x7f) << 7) | (bytes[9]! & 0x7f));
  }
  const start = offset;
  let frames = 0;
  let header: Buffer | null = null;
  let sampleRate = 24000;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff && (bytes[offset + 1]! & 0xe0) === 0xe0) {
    const bitrate = MPEG2_L3_BITRATES[(bytes[offset + 2]! >> 4) & 0x0f] ?? 0;
    sampleRate = MPEG2_SAMPLE_RATES[(bytes[offset + 2]! >> 2) & 0x03] ?? 24000;
    const size = Math.floor((72 * bitrate * 1000) / sampleRate) + ((bytes[offset + 2]! >> 1) & 0x01);
    if (size <= 4) {
      break;
    }
    header ??= Buffer.from(bytes.subarray(offset, offset + 4));
    frames += 1;
    offset += size;
  }
  if (!header) {
    throw new Error('edge-tts returned no MPEG audio frames');
  }
  return { bytes: bytes.subarray(start, offset), seconds: (frames * 576) / sampleRate, header };
}

/** Silent MPEG-2 Layer III frames: a valid header followed by zeroed side info and main data. */
function mp3Silence(header: Buffer, ms: number): { bytes: Buffer; seconds: number } {
  const h = Buffer.from(header);
  h[2] = h[2]! & ~0x02;
  const bitrate = MPEG2_L3_BITRATES[(h[2]! >> 4) & 0x0f]!;
  const sampleRate = MPEG2_SAMPLE_RATES[(h[2]! >> 2) & 0x03]!;
  const frame = Buffer.alloc(Math.floor((72 * bitrate * 1000) / sampleRate));
  h.copy(frame, 0);
  const count = Math.max(1, Math.round((ms / 1000) * (sampleRate / 576)));
  return { bytes: Buffer.concat(Array.from({ length: count }, () => frame)), seconds: (count * 576) / sampleRate };
}

function signed(value: number, unit: string): string {
  return `${value >= 0 ? '+' : ''}${value}${unit}`;
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Text as the voice should read it: `<short pause>` becomes an ellipsis, other
 * vocal tags are dropped (Edge can't perform them), and shouted ALL-CAPS words
 * are lowercased so they aren't spelled out letter by letter.
 */
export function speakable(text: string): string {
  return text
    .replace(/<short pause>/gi, '... ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\b[A-Z]{4,}\b/g, (word) => word.toLowerCase())
    .replace(/([.!?…,;:—])\s*\.\.\./g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** One Edge request: consecutive beats with the same delivery are read in a single take. */
type Take = { text: string; lines: string[]; rate: number; volume: number; pauseAfter: number };

export type EdgeVoice = { voice: string; rate: string };
export type DeliveryFor = (mood: Beat['mood']) => MoodDelivery;

function planTakes(beats: Beat[], delivery: DeliveryFor): Take[] {
  const takes: Take[] = [];
  let joinable = false;
  for (const beat of beats) {
    const mood = delivery(beat.mood);
    const parts = beat.text.split(/<long pause>/i);
    parts.forEach((part, index) => {
      const isLast = index === parts.length - 1;
      const pauseAfter = isLast ? mood.pause_after_ms : LONG_PAUSE_MS;
      const text = speakable(part);
      const previous = takes[takes.length - 1];
      if (!text) {
        if (previous) {
          previous.pauseAfter = Math.max(previous.pauseAfter, pauseAfter);
        }
        joinable = false;
        return;
      }
      const lines = splitSentences(stripVocalTags(part));
      if (joinable && previous && previous.rate === mood.rate && previous.volume === mood.volume) {
        previous.text += ` ${text}`;
        previous.lines.push(...lines);
        previous.pauseAfter = pauseAfter;
      } else {
        takes.push({ text, lines, rate: mood.rate, volume: mood.volume, pauseAfter });
      }
      joinable = isLast;
    });
  }
  return takes;
}

/** Edge closes connections from clients that open them too quickly, so requests are spaced out. */
const EDGE_MIN_GAP_MS = Number(process.env.EDGE_MIN_GAP_MS ?? 1200);
let nextEdgeSlot = 0;

async function edgeSlot(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextEdgeSlot);
  nextEdgeSlot = at + EDGE_MIN_GAP_MS;
  if (at > now) {
    await sleep(at - now);
  }
}

/**
 * Optional path to the Python `edge-tts` CLI. Some networks get their msedge-tts
 * connections closed while the CLI still works, so local scripts can use it instead.
 */
const EDGE_TTS_CLI = process.env.EDGE_TTS_CLI?.trim();

async function synthesize(voice: string, text: string, rate: string, volume: string): Promise<Buffer> {
  if (EDGE_TTS_CLI) {
    const dir = await mkdtemp(join(tmpdir(), 'edge-'));
    const out = join(dir, 'take.mp3');
    try {
      await execFileAsync(EDGE_TTS_CLI, ['--voice', voice, `--rate=${rate}`, `--volume=${volume}`, '--text', text, '--write-media', out]);
      return await readFile(out);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXml(text), { rate, volume });
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(chunk as Buffer);
    }
    return Buffer.concat(chunks);
  } finally {
    tts.close();
  }
}

async function edgeSpeak(voice: EdgeVoice, take: Take): Promise<Mp3Clip> {
  // Pitch is left at the voice's natural level; shifting it is the quickest way to sound robotic.
  const rate = signed((Number.parseInt(voice.rate, 10) || 0) + take.rate, '%');
  const volume = signed(take.volume, '%');
  for (let attempt = 1; ; attempt += 1) {
    await edgeSlot();
    try {
      return parseMp3(await synthesize(voice.voice, take.text, rate, volume));
    } catch (error) {
      if (attempt >= 6) {
        throw error;
      }
      await sleep(Math.min(60_000, 5000 * 2 ** (attempt - 1)));
    }
  }
}

/** Reads the beats in as few natural takes as possible, joined by short silences, with subtitle timings. */
export async function renderBeats(voice: EdgeVoice, beats: Beat[], delivery: DeliveryFor): Promise<Rendered> {
  const parts: Buffer[] = [];
  const subtitles: NarrationCue[] = [];
  let cursor = 0;
  const push = (clip: { bytes: Buffer; seconds: number }) => {
    parts.push(clip.bytes);
    cursor += clip.seconds;
  };

  const takes = planTakes(beats, delivery);
  for (const [index, take] of takes.entries()) {
    const start = cursor;
    const clip = await edgeSpeak(voice, take);
    push(clip);
    const chars = take.lines.reduce((sum, line) => sum + line.length, 0) || 1;
    let at = start;
    for (const text of take.lines) {
      const end = at + (text.length / chars) * clip.seconds;
      subtitles.push({ text, start: round(at), end: round(end) });
      at = end;
    }
    if (index < takes.length - 1) {
      push(mp3Silence(clip.header, take.pauseAfter));
    }
  }

  const last = subtitles[subtitles.length - 1];
  if (last) {
    last.end = round(cursor);
  }
  return { audio: Buffer.concat(parts), duration: cursor, subtitles };
}

/** Voices a story's beats with its own narrator and the catalog's mood delivery. */
export function renderWithEdge(story: CatalogStory, beats: Beat[]): Promise<Rendered> {
  return renderBeats(story.voices.edge, beats, moodDelivery);
}
