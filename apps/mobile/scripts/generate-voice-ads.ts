/// <reference types="node" />
/**
 * Voices the in-app audio ads (house promos) with edge-tts.
 *
 *   EDGE_TTS=$PWD/.venv-tts/bin/edge-tts npx tsx scripts/generate-voice-ads.ts
 *
 * Writes assets/audio/ads/<id>.mp3 and src/data/voiceAds.ts.
 * Edit AD_COPY to change what the ads say, then rerun.
 */
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

import type { SubtitleCue } from '../src/data/narration';
import type { StoryLanguage } from '../src/data/stories';

const execFileAsync = promisify(execFile);
const ROOT = join(import.meta.dirname, '..');
const OUT_DIR = join(ROOT, 'assets/audio/ads');

/** Announcer voice per language, kept apart from story narration by a brighter delivery. */
const ANNOUNCERS: Record<StoryLanguage, string> = {
  English: 'en-US-EmmaNeural',
  Tagalog: 'fil-PH-BlessicaNeural',
  Spanish: 'es-MX-DaliaNeural',
  Korean: 'ko-KR-SunHiNeural',
  Japanese: 'ja-JP-NanamiNeural',
  Indonesian: 'id-ID-GadisNeural',
  Chinese: 'zh-CN-XiaoxiaoNeural',
};

const AD_COPY: Record<StoryLanguage, Record<'waitlist' | 'share', string>> = {
  English: {
    waitlist:
      'This story is brought to you by Biboy Stories. Video versions of your favorite stories are coming soon. Join the waitlist in the app, and be the first to watch.',
    share:
      'Enjoying the story? Share Biboy Stories with a friend. New episodes every day, free to listen. Now, back to the story.',
  },
  Tagalog: {
    waitlist:
      'Ang kwentong ito ay hatid sa inyo ng Biboy Stories. Malapit nang dumating ang video ng inyong mga paboritong kwento. Sumali sa waitlist sa app, at maging unang manood.',
    share:
      'Nag-eenjoy ka ba sa kwento? Ibahagi ang Biboy Stories sa iyong mga kaibigan. May bagong kabanata araw-araw, libreng pakinggan. Balik tayo sa kwento.',
  },
  Spanish: {
    waitlist:
      'Esta historia te la trae Biboy Stories. Muy pronto llegarán las versiones en video de tus historias favoritas. Únete a la lista de espera en la app, y sé el primero en verlas.',
    share:
      '¿Te gusta la historia? Comparte Biboy Stories con tus amigos. Nuevos episodios cada día, gratis. Ahora, volvamos a la historia.',
  },
  Korean: {
    waitlist:
      '이 이야기는 비보이 스토리즈가 함께합니다. 좋아하는 이야기의 영상 버전이 곧 찾아옵니다. 앱에서 대기 명단에 등록하고 가장 먼저 만나보세요.',
    share:
      '이야기가 마음에 드시나요? 친구에게 비보이 스토리즈를 공유해 주세요. 매일 새로운 에피소드를 무료로 들을 수 있어요. 그럼, 이야기로 돌아갈게요.',
  },
  Japanese: {
    waitlist:
      'この物語は、ビボーイ・ストーリーズがお届けします。お気に入りの物語の動画版が、まもなく登場します。アプリでウェイトリストに登録して、いち早くご覧ください。',
    share:
      '物語を楽しんでいますか？ビボーイ・ストーリーズを友だちにシェアしてください。毎日新しいエピソードを無料でお楽しみいただけます。それでは、物語に戻りましょう。',
  },
  Indonesian: {
    waitlist:
      'Cerita ini dipersembahkan oleh Biboy Stories. Versi video dari cerita favoritmu akan segera hadir. Gabung daftar tunggu di aplikasi, dan jadilah yang pertama menonton.',
    share:
      'Suka ceritanya? Bagikan Biboy Stories ke teman-temanmu. Episode baru setiap hari, gratis didengarkan. Sekarang, kembali ke cerita.',
  },
  Chinese: {
    waitlist: '本故事由Biboy Stories为您呈现。您喜爱的故事视频版即将上线。快在应用中加入等候名单，抢先观看。',
    share: '喜欢这个故事吗？把Biboy Stories分享给你的朋友吧。每天都有免费的新剧集。现在，让我们回到故事。',
  },
};

const LANGUAGE_CODES: Record<StoryLanguage, string> = {
  English: 'en',
  Tagalog: 'tl',
  Spanish: 'es',
  Korean: 'ko',
  Japanese: 'ja',
  Indonesian: 'id',
  Chinese: 'zh',
};

function srtSeconds(stamp: string): number {
  const [h, m, rest] = stamp.split(':');
  const [s, ms] = rest!.split(/[,.]/);
  return Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms) / 1000;
}

/** Sentence cues from edge-tts's SRT output. */
function parseSrt(srt: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  for (const block of srt.replace(/\r/g, '').split(/\n\n+/)) {
    const lines = block.trim().split('\n');
    const timing = lines.find((line) => line.includes('-->'));
    if (!timing) {
      continue;
    }
    const [start, end] = timing.split('-->').map((part) => srtSeconds(part.trim()));
    const text = lines.slice(lines.indexOf(timing) + 1).join(' ').trim();
    if (text) {
      cues.push({ text, start: Math.round(start! * 100) / 100, end: Math.round(end! * 100) / 100 });
    }
  }
  return cues;
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  const entries: string[] = [];
  for (const [language, ads] of Object.entries(AD_COPY) as [StoryLanguage, Record<string, string>][]) {
    for (const [kind, text] of Object.entries(ads)) {
      const id = `${LANGUAGE_CODES[language]}-${kind}`;
      const mp3 = join(OUT_DIR, `${id}.mp3`);
      const srt = join(OUT_DIR, `${id}.srt`);
      await execFileAsync(process.env.EDGE_TTS ?? 'edge-tts', [
        '--voice',
        ANNOUNCERS[language],
        '--rate=+6%',
        '--pitch=+2Hz',
        '--text',
        text,
        '--write-media',
        mp3,
        '--write-subtitles',
        srt,
      ]);
      const subtitles = parseSrt(readFileSync(srt, 'utf8'));
      rmSync(srt);
      entries.push(
        `  { id: ${JSON.stringify(id)}, language: ${JSON.stringify(language)}, source: require('../../assets/audio/ads/${id}.mp3'), subtitles: ${JSON.stringify(subtitles)} },`,
      );
      console.log(`${id}: ${subtitles.length} cues`);
    }
  }
  writeFileSync(
    join(ROOT, 'src/data/voiceAds.ts'),
    `/** Generated by scripts/generate-voice-ads.ts. Short spoken promos played between episodes. */
import type { SubtitleCue } from './narration';
import type { StoryLanguage } from './stories';

export type VoiceAd = { id: string; language: StoryLanguage; source: number; subtitles: SubtitleCue[] };

export const VOICE_ADS: VoiceAd[] = [
${entries.join('\n')}
];
`,
  );
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
