import { Mp3Encoder } from '@breezystack/lamejs';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

import { moodDelivery, splitSentences, stripVocalTags, type Beat, type CatalogStory } from './catalog.js';
import type { NarrationCue } from './store.js';

/** Renders performed beats to MP3 plus subtitle cues, with edge-tts or Gemini TTS. */

export type Rendered = { audio: Buffer; duration: number; subtitles: NarrationCue[] };

export class DailyQuotaError extends Error {
  constructor(readonly retryAt: Date) {
    super('Gemini daily quota exhausted');
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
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

const PAUSE_TAGS: Record<string, number> = { '<short pause>': 350, '<long pause>': 900 };
/** Edge cannot perform vocal bursts, so they become a brief beat of silence. */
const EDGE_TAG_PAUSE = 250;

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

async function edgeSpeak(
  voice: CatalogStory['voices']['edge'],
  beat: Beat,
  text: string,
): Promise<Mp3Clip> {
  const mood = moodDelivery(beat.mood);
  for (let attempt = 1; ; attempt += 1) {
    const tts = new MsEdgeTTS();
    try {
      await tts.setMetadata(voice.voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(escapeXml(text), {
        rate: signed(Number.parseInt(voice.rate, 10) + mood.rate, '%'),
        pitch: signed(Number.parseInt(voice.pitch, 10) + mood.pitch, 'Hz'),
        volume: signed(mood.volume, '%'),
      });
      const chunks: Buffer[] = [];
      for await (const chunk of audioStream) {
        chunks.push(chunk as Buffer);
      }
      return parseMp3(Buffer.concat(chunks));
    } catch (error) {
      if (attempt >= 4) {
        throw error;
      }
      await sleep(attempt * 3000);
    } finally {
      tts.close();
    }
  }
}

/** Synthesizes each beat with its mood's prosody and measures exact subtitle timings. */
export async function renderWithEdge(story: CatalogStory, beats: Beat[]): Promise<Rendered> {
  const parts: Buffer[] = [];
  const subtitles: NarrationCue[] = [];
  let header: Buffer | null = null;
  let cursor = 0;
  const push = (clip: { bytes: Buffer; seconds: number }) => {
    parts.push(clip.bytes);
    cursor += clip.seconds;
  };

  for (const beat of beats) {
    const beatStart = cursor;
    for (const piece of beat.text.split(/(<[^>]+>)/)) {
      if (/^<[^>]+>$/.test(piece)) {
        if (header) {
          push(mp3Silence(header, PAUSE_TAGS[piece] ?? EDGE_TAG_PAUSE));
        }
      } else if (piece.trim()) {
        const clip = await edgeSpeak(story.voices.edge, beat, piece.trim());
        header ??= clip.header;
        push(clip);
      }
    }
    const lines = splitSentences(stripVocalTags(beat.text));
    const chars = lines.reduce((sum, line) => sum + line.length, 0) || 1;
    let at = beatStart;
    for (const text of lines) {
      const end = at + (text.length / chars) * (cursor - beatStart);
      subtitles.push({ text, start: round(at), end: round(end) });
      at = end;
    }
    if (header) {
      push(mp3Silence(header, moodDelivery(beat.mood).pause_after_ms));
    }
  }

  const last = subtitles[subtitles.length - 1];
  if (last) {
    last.end = round(cursor);
  }
  return { audio: Buffer.concat(parts), duration: cursor, subtitles };
}

// ---- Gemini TTS -------------------------------------------------------------

const SAMPLE_RATE = 24000;
const TTS_MODEL = process.env.GEMINI_TTS_MODEL ?? 'gemini-3.8-flash-tts';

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
  let first = 0;
  while (first < samples.length && Math.abs(samples[first]!) < 600) first += 1;
  let last = samples.length - 1;
  while (last > first && Math.abs(samples[last]!) < 600) last -= 1;
  return { start: first / SAMPLE_RATE, end: (last + 1) / SAMPLE_RATE };
}

async function geminiTts(voice: string, beats: Beat[]): Promise<Buffer> {
  const body = {
    model: TTS_MODEL,
    input: [
      {
        type: 'user_input',
        content: beats.map((beat) => {
          const mood = moodDelivery(beat.mood);
          return {
            type: 'text',
            text: `${beat.text} ${mood.pause_after_ms >= 750 ? '<long pause>' : '<short pause>'}`,
            annotations: [{ type: 'speech_metadata', style: mood.style }],
          };
        }),
      },
    ],
    response_format: { type: 'audio', mime_type: 'audio/l16', sample_rate: SAMPLE_RATE },
    generation_config: { speech_config: [{ voice }] },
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

/**
 * Performs all beats in one request (each with its own acting direction). The
 * clip has no per-line timings, so subtitle lines are spread over the spoken span
 * by character count, with each beat's trailing pause weighted in.
 */
export async function renderWithGemini(voice: string, beats: Beat[]): Promise<Rendered> {
  const speech = await geminiTts(voice, beats);
  const pcm = Buffer.concat([speech, Buffer.alloc(Math.round(0.4 * SAMPLE_RATE) * 2)]);
  const duration = pcm.length / 2 / SAMPLE_RATE;

  const { start, end } = speechBounds(speech);
  const lines = beats.flatMap((beat) => {
    const sentences = splitSentences(stripVocalTags(beat.text));
    return sentences.map((text, index) => ({
      text,
      gap: index === sentences.length - 1 ? moodDelivery(beat.mood).pause_after_ms / 1000 : 0.15,
    }));
  });
  const totalGap = lines.reduce((sum, line) => sum + line.gap, 0);
  const totalChars = lines.reduce((sum, line) => sum + line.text.length, 0) || 1;
  const perChar = Math.max(0, end - start - totalGap) / totalChars;
  let at = start;
  const subtitles = lines.map((line) => {
    const cueStart = at;
    at += line.text.length * perChar;
    const cue = { text: line.text, start: round(cueStart), end: round(at) };
    at += line.gap;
    return cue;
  });
  const last = subtitles[subtitles.length - 1];
  if (last) {
    last.end = round(duration);
  }
  return { audio: encodeMp3(pcm), duration, subtitles };
}
