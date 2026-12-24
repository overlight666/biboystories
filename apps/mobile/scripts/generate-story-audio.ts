/// <reference types="node" />
/**
 * Regenerates the bundled Episode 1 narration with edge-tts, using the API's
 * renderer (services/api/src/voices.ts) so bundled and generated episodes sound
 * the same. Subtitle timings are measured from the audio.
 *
 *   npx tsx scripts/generate-story-audio.ts
 *   npx tsx scripts/generate-story-audio.ts --only=season-glass-crown,season-night-ledger
 *   npx tsx scripts/generate-story-audio.ts --reshuffle   # pick new random voices for every story
 *
 * If msedge-tts connections keep closing on your network, use the Python CLI:
 *   python3 -m venv .venv-tts && .venv-tts/bin/pip install edge-tts
 *   EDGE_TTS_CLI=../../.venv-tts/bin/edge-tts npx tsx scripts/generate-story-audio.ts
 *
 * Stories whose voice is no longer in VOICES get a new one automatically. Rerun
 * scripts/export-story-catalog.ts afterwards so the API voices later episodes alike.
 *
 * Writes assets/audio/stories/<id>.mp3, src/data/storyVoices.ts and src/data/storySubtitles.ts.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { renderBeats } from '../../../services/api/src/voices';
import { narrationBeats, type SubtitleCue } from '../src/data/narration';
import { STORIES, type StoryLanguage } from '../src/data/stories';
import { STORY_SUBTITLES } from '../src/data/storySubtitles';
import { STORY_VOICES, type StoryVoice } from '../src/data/storyVoices';
import { MOODS } from './narrationMoods';

const ROOT = join(import.meta.dirname, '..');

/** The most natural-sounding Edge voices per language; English uses the conversational Multilingual voices. */
const VOICES: Record<StoryLanguage, { id: string; narrator: string }[]> = {
  English: [
    { id: 'en-US-AndrewMultilingualNeural', narrator: 'Andrew' },
    { id: 'en-US-AvaMultilingualNeural', narrator: 'Ava' },
    { id: 'en-US-BrianMultilingualNeural', narrator: 'Brian' },
    { id: 'en-US-EmmaMultilingualNeural', narrator: 'Emma' },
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
    if (voice && !VOICES[story.language].some((item) => item.id === voice!.voice)) {
      voice = undefined;
    }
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
        rate: signed(randomInt(-5, 0), '%'),
        pitch: '+0Hz',
        geminiVoice: STORY_VOICES[story.id]?.geminiVoice,
      };
    }
    if (!voice.geminiVoice) {
      if (geminiDeck.length === 0) {
        geminiDeck = shuffled(GEMINI_VOICES);
      }
      voice = { ...voice, geminiVoice: geminiDeck.pop()! };
    }
    assigned[story.id] = { ...voice, pitch: '+0Hz' };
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
  /** Kept at +0Hz: the renderer never shifts pitch. */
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

async function renderStory(storyId: string, voice: StoryVoice): Promise<SubtitleCue[]> {
  const story = STORIES.find((item) => item.id === storyId)!;
  const rendered = await renderBeats(voice, narrationBeats(story), (mood) => {
    const delivery = MOODS[mood as keyof typeof MOODS] ?? MOODS.warm;
    return { rate: delivery.rate, volume: delivery.volume, pause_after_ms: delivery.pauseAfter };
  });
  writeFileSync(join(ROOT, 'assets/audio/stories', `${story.id}.mp3`), rendered.audio);
  return rendered.subtitles;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const only = args.find((arg) => arg.startsWith('--only='))?.split('=')[1]?.split(',');
  const concurrency = Number(args.find((arg) => arg.startsWith('--concurrency='))?.split('=')[1] ?? 4);

  const voices = assignVoices(args.includes('--reshuffle'));
  const subtitles: Record<string, SubtitleCue[]> = { ...STORY_SUBTITLES };
  const queue = STORIES.filter((story) => !only || only.includes(story.id));

  const worker = async () => {
    for (let story = queue.shift(); story; story = queue.shift()) {
      const voice = voices[story.id]!;
      subtitles[story.id] = await renderStory(story.id, voice);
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
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
