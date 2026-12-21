/// <reference types="node" />
/**
 * Regenerates the bundled (offline fallback) story narration with edge-tts.
 * Each beat in src/data/narrations is synthesized with its mood's rate / pitch /
 * volume, joined with pauses, and the measured timings are written as subtitles.
 *
 * Gemini narration is produced by the API's narration worker on Railway; see
 * scripts/export-narration-jobs.ts.
 *
 *   pip install edge-tts
 *   npx tsx scripts/generate-story-audio.ts
 *   npx tsx scripts/generate-story-audio.ts --only=season-glass-crown,season-night-ledger
 *   npx tsx scripts/generate-story-audio.ts --reshuffle   # pick new random voices for every story
 *
 * Env: EDGE_TTS (edge-tts binary, default "edge-tts").
 *
 * Writes assets/audio/stories/<id>.mp3, src/data/storyVoices.ts and src/data/storySubtitles.ts.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { narrationBeats, splitSentences, stripVocalTags, type SubtitleCue } from '../src/data/narration';
import { STORIES, type StoryLanguage } from '../src/data/stories';
import { STORY_SUBTITLES } from '../src/data/storySubtitles';
import { STORY_VOICES, type StoryVoice } from '../src/data/storyVoices';
import { MOODS, type MoodDelivery } from './narrationMoods';

const execFileAsync = promisify(execFile);
const ROOT = join(import.meta.dirname, '..');

const VOICES: Record<StoryLanguage, { id: string; narrator: string }[]> = {
  English: [
    { id: 'en-US-AvaNeural', narrator: 'Ava' },
    { id: 'en-US-AndrewNeural', narrator: 'Andrew' },
    { id: 'en-US-EmmaNeural', narrator: 'Emma' },
    { id: 'en-US-BrianNeural', narrator: 'Brian' },
    { id: 'en-US-AriaNeural', narrator: 'Aria' },
    { id: 'en-US-ChristopherNeural', narrator: 'Christopher' },
    { id: 'en-US-JennyNeural', narrator: 'Jenny' },
    { id: 'en-US-GuyNeural', narrator: 'Guy' },
    { id: 'en-US-MichelleNeural', narrator: 'Michelle' },
    { id: 'en-US-EricNeural', narrator: 'Eric' },
    { id: 'en-US-RogerNeural', narrator: 'Roger' },
    { id: 'en-US-SteffanNeural', narrator: 'Steffan' },
    { id: 'en-GB-HollieNeural', narrator: 'Hollie' },
    { id: 'en-GB-OliverNeural', narrator: 'Oliver' },
  ],
  Tagalog: [
    { id: 'fil-PH-AngeloNeural', narrator: 'Angelo' },
    { id: 'fil-PH-BlessicaNeural', narrator: 'Blessica' },
  ],
  Spanish: [
    { id: 'es-ES-AlvaroNeural', narrator: 'Álvaro' },
    { id: 'es-ES-ElviraNeural', narrator: 'Elvira' },
    { id: 'es-ES-XimenaNeural', narrator: 'Ximena' },
    { id: 'es-MX-DaliaNeural', narrator: 'Dalia' },
    { id: 'es-MX-JorgeNeural', narrator: 'Jorge' },
  ],
  Korean: [
    { id: 'ko-KR-SunHiNeural', narrator: 'SunHi' },
    { id: 'ko-KR-InJoonNeural', narrator: 'InJoon' },
    { id: 'ko-KR-HyunsuMultilingualNeural', narrator: 'Hyunsu' },
  ],
  Japanese: [
    { id: 'ja-JP-NanamiNeural', narrator: 'Nanami' },
    { id: 'ja-JP-KeitaNeural', narrator: 'Keita' },
  ],
  Indonesian: [
    { id: 'id-ID-GadisNeural', narrator: 'Gadis' },
    { id: 'id-ID-ArdiNeural', narrator: 'Ardi' },
  ],
  Chinese: [
    { id: 'zh-CN-XiaoxiaoNeural', narrator: 'Xiaoxiao' },
    { id: 'zh-CN-YunxiNeural', narrator: 'Yunxi' },
    { id: 'zh-CN-XiaoyiNeural', narrator: 'Xiaoyi' },
    { id: 'zh-CN-YunjianNeural', narrator: 'Yunjian' },
    { id: 'zh-CN-YunyangNeural', narrator: 'Yunyang' },
  ],
};

/** Gemini prebuilt voices that suit long-form storytelling; all are multilingual. */
const GEMINI_VOICES = [
  'Sulafat',
  'Gacrux',
  'Charon',
  'Achernar',
  'Enceladus',
  'Algenib',
  'Vindemiatrix',
  'Despina',
  'Algieba',
  'Iapetus',
  'Kore',
  'Orus',
];

const PAUSE_TAGS: Record<string, number> = {
  '<short pause>': 350,
  '<long pause>': 900,
};

/** Edge cannot perform vocal bursts, so they become a brief beat of silence. */
const EDGE_TAG_PAUSE = 250;

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function signed(value: number, unit: string): string {
  return `${value >= 0 ? '+' : ''}${value}${unit}`;
}

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i);
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

function assignVoices(reshuffle: boolean): Record<string, StoryVoice> {
  const assigned: Record<string, StoryVoice> = {};
  const decks = new Map<StoryLanguage, { id: string; narrator: string }[]>();
  let geminiDeck: string[] = [];

  for (const story of STORIES) {
    let voice = reshuffle ? undefined : STORY_VOICES[story.id];
    if (!voice) {
      let deck = decks.get(story.language);
      if (!deck || deck.length === 0) {
        deck = shuffled(VOICES[story.language]);
        decks.set(story.language, deck);
      }
      const pick = deck.pop()!;
      voice = {
        voice: pick.id,
        narrator: pick.narrator,
        rate: signed(randomInt(-8, 4), '%'),
        pitch: signed(randomInt(-6, 6), 'Hz'),
      };
    }
    if (!voice.geminiVoice) {
      if (geminiDeck.length === 0) {
        geminiDeck = shuffled(GEMINI_VOICES);
      }
      voice = { ...voice, geminiVoice: geminiDeck.pop()! };
    }
    assigned[story.id] = voice;
  }
  return assigned;
}

function writeVoicesModule(voices: Record<string, StoryVoice>): void {
  const entries = STORIES.map((story) => `  ${JSON.stringify(story.id)}: ${JSON.stringify(voices[story.id])},`);
  const source = `/** Generated by scripts/generate-story-audio.ts. Narrator voice assigned to each story. */
export type StoryVoice = {
  voice: string;
  /** Display name of the narrator heard in the bundled audio. */
  narrator: string;
  rate: string;
  pitch: string;
  /** Voice used by the API's Gemini narration worker. */
  geminiVoice?: string;
};

export const STORY_VOICES: Record<string, StoryVoice> = {
${entries.join('\n')}
};
`;
  writeFileSync(join(ROOT, 'src/data/storyVoices.ts'), source);
}

function writeSubtitlesModule(subtitles: Record<string, SubtitleCue[]>): void {
  const entries = STORIES.filter((story) => subtitles[story.id]).map(
    (story) => `  ${JSON.stringify(story.id)}: ${JSON.stringify(subtitles[story.id])},`,
  );
  const source = `/** Generated by scripts/generate-story-audio.ts. Subtitle timings measured from the bundled audio. */
import type { SubtitleCue } from './narration';

export const STORY_SUBTITLES: Record<string, SubtitleCue[]> = {
${entries.join('\n')}
};
`;
  writeFileSync(join(ROOT, 'src/data/storySubtitles.ts'), source);
}

/** Splits a beat into spoken chunks and pauses; edge-tts cannot perform vocal tags. */
function chunkBeat(text: string): ({ speak: string } | { pause: number })[] {
  const chunks: ({ speak: string } | { pause: number })[] = [];
  for (const piece of text.split(/(<[^>]+>)/)) {
    if (/^<[^>]+>$/.test(piece)) {
      chunks.push({ pause: PAUSE_TAGS[piece] ?? EDGE_TAG_PAUSE });
    } else if (piece.trim()) {
      chunks.push({ speak: piece.trim() });
    }
  }
  return chunks;
}

// ---- MP3 frames -------------------------------------------------------------

/** Encoded audio clip plus its exact duration in seconds. */
type Clip = { bytes: Buffer; seconds: number };

const MPEG2_L3_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const MPEG2_SAMPLE_RATES = [22050, 24000, 16000];

/** Strips ID3 tags and measures an MPEG-2 Layer III stream (edge-tts output) by walking its frames. */
function parseMp3(bytes: Buffer): Clip & { header: Buffer } {
  let offset = 0;
  if (bytes.subarray(0, 3).toString('latin1') === 'ID3') {
    const size = ((bytes[6]! & 0x7f) << 21) | ((bytes[7]! & 0x7f) << 14) | ((bytes[8]! & 0x7f) << 7) | (bytes[9]! & 0x7f);
    offset = 10 + size;
  }
  const start = offset;
  let frames = 0;
  let header: Buffer | null = null;
  let sampleRate = 24000;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff || (bytes[offset + 1]! & 0xe0) !== 0xe0) {
      break;
    }
    const bitrate = MPEG2_L3_BITRATES[(bytes[offset + 2]! >> 4) & 0x0f] ?? 0;
    sampleRate = MPEG2_SAMPLE_RATES[(bytes[offset + 2]! >> 2) & 0x03] ?? 24000;
    const padding = (bytes[offset + 2]! >> 1) & 0x01;
    const size = Math.floor((72 * bitrate * 1000) / sampleRate) + padding;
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
function mp3Silence(header: Buffer, ms: number): Clip {
  const h = Buffer.from(header);
  h[2] = h[2]! & ~0x02;
  const bitrate = MPEG2_L3_BITRATES[(h[2]! >> 4) & 0x0f]!;
  const sampleRate = MPEG2_SAMPLE_RATES[(h[2]! >> 2) & 0x03]!;
  const size = Math.floor((72 * bitrate * 1000) / sampleRate);
  const count = Math.max(1, Math.round((ms / 1000) * (sampleRate / 576)));
  const frame = Buffer.alloc(size);
  h.copy(frame, 0);
  return { bytes: Buffer.concat(Array.from({ length: count }, () => frame)), seconds: (count * 576) / sampleRate };
}

// ---- Rendering --------------------------------------------------------------

function offset(base: string, delta: number, unit: string): string {
  return signed(Number.parseInt(base, 10) + delta, unit);
}

async function edgeSpeak(text: string, voice: StoryVoice, mood: MoodDelivery, workDir: string): Promise<Clip & { header: Buffer }> {
  const out = join(workDir, `${Math.random().toString(36).slice(2)}.mp3`);
  const args = [
    '--voice',
    voice.voice,
    `--rate=${offset(voice.rate, mood.rate, '%')}`,
    `--pitch=${offset(voice.pitch, mood.pitch, 'Hz')}`,
    `--volume=${signed(mood.volume, '%')}`,
    '--text',
    text,
    '--write-media',
    out,
  ];
  for (let attempt = 1; ; attempt += 1) {
    try {
      await execFileAsync(process.env.EDGE_TTS ?? 'edge-tts', args);
      return parseMp3(readFileSync(out));
    } catch (error) {
      if (attempt >= 4) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
    }
  }
}

async function renderStory(storyId: string, voice: StoryVoice, workDir: string): Promise<SubtitleCue[]> {
  const story = STORIES.find((item) => item.id === storyId)!;
  const clips: Clip[] = [];
  const cues: SubtitleCue[] = [];
  let header: Buffer | null = null;
  let cursor = 0;

  const push = (clip: Clip) => {
    clips.push(clip);
    cursor += clip.seconds;
  };

  for (const beat of narrationBeats(story)) {
    const mood = MOODS[beat.mood];
    const beatStart = cursor;
    for (const chunk of chunkBeat(beat.text)) {
      if ('pause' in chunk) {
        if (header) {
          push(mp3Silence(header, chunk.pause));
        }
        continue;
      }
      const clip = await edgeSpeak(chunk.speak, voice, mood, workDir);
      header ??= clip.header;
      push(clip);
    }
    const beatEnd = cursor;
    const sentences = splitSentences(stripVocalTags(beat.text));
    const chars = sentences.reduce((sum, line) => sum + line.length, 0);
    let at = beatStart;
    for (const text of sentences) {
      const end = at + (text.length / chars) * (beatEnd - beatStart);
      cues.push({ text, start: Math.round(at * 100) / 100, end: Math.round(end * 100) / 100 });
      at = end;
    }
    if (header) {
      push(mp3Silence(header, mood.pauseAfter));
    }
  }

  writeFileSync(join(ROOT, 'assets/audio/stories', `${story.id}.mp3`), Buffer.concat(clips.map((clip) => clip.bytes)));
  const last = cues[cues.length - 1];
  if (last) {
    last.end = Math.round(cursor * 100) / 100;
  }
  return cues;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const only = args.find((arg) => arg.startsWith('--only='))?.split('=')[1]?.split(',');
  const concurrency = Number(args.find((arg) => arg.startsWith('--concurrency='))?.split('=')[1] ?? 4);

  const voices = assignVoices(args.includes('--reshuffle'));
  const subtitles: Record<string, SubtitleCue[]> = { ...STORY_SUBTITLES };
  const queue = STORIES.filter((story) => !only || only.includes(story.id));
  const workDir = mkdtempSync(join(tmpdir(), 'story-audio-'));

  const worker = async () => {
    for (let story = queue.shift(); story; story = queue.shift()) {
      const voice = voices[story.id]!;
      subtitles[story.id] = await renderStory(story.id, voice, workDir);
      const narrator = VOICES[story.language].find((item) => item.id === voice.voice)?.narrator ?? voice.narrator;
      voices[story.id] = { ...voice, narrator };
      console.log(`${story.id}: ${voice.voice}`);
    }
  };

  try {
    await Promise.all(Array.from({ length: concurrency }, worker));
  } finally {
    writeVoicesModule(voices);
    writeSubtitlesModule(subtitles);
    rmSync(workDir, { recursive: true, force: true });
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
