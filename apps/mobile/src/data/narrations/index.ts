import type { NarrationBeat } from '../narration';
import { ENGLISH_NARRATIONS } from './english';
import { INDONESIAN_CHINESE_NARRATIONS } from './indonesianChinese';
import { SPANISH_KOREAN_JAPANESE_NARRATIONS } from './spanishKoreanJapanese';
import { TAGALOG_NARRATIONS } from './tagalog';

/** Performed episode-1 scripts, keyed by story id. Written in each story's language. */
export const STORY_NARRATIONS: Record<string, NarrationBeat[]> = {
  ...ENGLISH_NARRATIONS,
  ...TAGALOG_NARRATIONS,
  ...SPANISH_KOREAN_JAPANESE_NARRATIONS,
  ...INDONESIAN_CHINESE_NARRATIONS,
};
