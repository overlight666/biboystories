import type { NarrationMood } from '../src/data/narration';

export type MoodDelivery = {
  /**
   * Edge speaking-rate offset (%) added to the story's base rate. Kept small, and
   * pitch is never shifted: big prosody jumps between beats are what make the
   * narration sound synthetic.
   */
  rate: number;
  /** Edge volume offset (%). */
  volume: number;
  /** Silence after the beat, in ms. */
  pauseAfter: number;
};

export const MOODS: Record<NarrationMood, MoodDelivery> = {
  mysterious: { rate: -6, volume: 0, pauseAfter: 450 },
  ominous: { rate: -10, volume: -4, pauseAfter: 600 },
  tense: { rate: 2, volume: 0, pauseAfter: 350 },
  urgent: { rate: 8, volume: 4, pauseAfter: 300 },
  whisper: { rate: -8, volume: -14, pauseAfter: 500 },
  somber: { rate: -10, volume: -6, pauseAfter: 600 },
  tender: { rate: -6, volume: -6, pauseAfter: 450 },
  warm: { rate: -2, volume: 0, pauseAfter: 400 },
  hopeful: { rate: 0, volume: 0, pauseAfter: 400 },
  playful: { rate: 4, volume: 0, pauseAfter: 350 },
  excited: { rate: 8, volume: 4, pauseAfter: 300 },
  dramatic: { rate: -6, volume: 2, pauseAfter: 650 },
};
