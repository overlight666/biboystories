import type { NarrationMood } from '../src/data/narration';

export type MoodDelivery = {
  /** Edge prosody offsets added to the story's base voice settings. */
  rate: number;
  pitch: number;
  volume: number;
  /** Gemini speech_metadata.style, used by the API's narration worker. */
  style: string;
  /** Silence after the beat, in ms. */
  pauseAfter: number;
};

export const MOODS: Record<NarrationMood, MoodDelivery> = {
  announce: { rate: -8, pitch: -2, volume: 0, style: 'inviting storyteller opening an episode, clear and measured', pauseAfter: 750 },
  mysterious: { rate: -12, pitch: -4, volume: -8, style: 'low and mysterious, unhurried, drawing the listener in', pauseAfter: 550 },
  ominous: { rate: -18, pitch: -8, volume: -4, style: 'dark and ominous, slow, heavy with dread', pauseAfter: 850 },
  tense: { rate: 4, pitch: 2, volume: 0, style: 'tense and clipped, holding breath', pauseAfter: 450 },
  urgent: { rate: 14, pitch: 4, volume: 6, style: 'urgent and breathless, speaking rapidly', pauseAfter: 400 },
  whisper: { rate: -14, pitch: -5, volume: -35, style: 'hushed whisper, intimate and secretive', pauseAfter: 700 },
  somber: { rate: -16, pitch: -6, volume: -10, style: 'somber and grieving, heavy-hearted, slow', pauseAfter: 800 },
  tender: { rate: -10, pitch: 2, volume: -12, style: 'tender and soft, full of longing', pauseAfter: 600 },
  warm: { rate: -4, pitch: 2, volume: 0, style: 'warm and heartfelt', pauseAfter: 450 },
  hopeful: { rate: -2, pitch: 5, volume: 0, style: 'hopeful and uplifting, a smile in the voice', pauseAfter: 550 },
  playful: { rate: 6, pitch: 8, volume: 0, style: 'playful and teasing, light comic timing', pauseAfter: 450 },
  excited: { rate: 12, pitch: 10, volume: 8, style: 'excited and energetic, bright', pauseAfter: 400 },
  dramatic: { rate: -10, pitch: -3, volume: 6, style: 'dramatic and intense, building to a cliffhanger', pauseAfter: 900 },
};
