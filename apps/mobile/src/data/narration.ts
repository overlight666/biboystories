import { STORY_NARRATIONS } from './narrations';
import type { Story, StoryLanguage } from './stories';
import { STORY_SUBTITLES } from './storySubtitles';

export const EPISODE_ONE: Record<StoryLanguage, string> = {
  English: 'Episode 1.',
  Tagalog: 'Kabanata 1.',
  Spanish: 'Episodio 1.',
  Korean: '1화.',
  Japanese: '第1話。',
  Indonesian: 'Episode 1.',
  Chinese: '第1集。',
};

/** Delivery direction for one beat of narration; mapped to voice settings by the audio generator. */
export type NarrationMood =
  | 'announce'
  | 'mysterious'
  | 'ominous'
  | 'tense'
  | 'urgent'
  | 'whisper'
  | 'somber'
  | 'tender'
  | 'warm'
  | 'hopeful'
  | 'playful'
  | 'excited'
  | 'dramatic';

/**
 * One performed line. `text` is the verbatim transcript and may contain inline
 * vocal tags (`<sigh>`, `<gasp>`, `<breath>`, `<chuckle>`, `<short pause>`, `<long pause>`).
 */
export type NarrationBeat = {
  mood: NarrationMood;
  text: string;
};

const VOCAL_TAG = /<[^>]+>/g;

export function stripVocalTags(text: string): string {
  return text.replace(VOCAL_TAG, ' ').replace(/\s+/g, ' ').trim();
}

/** Performed narration for a story, falling back to the plain title + synopsis read. */
export function narrationBeats(story: Story): NarrationBeat[] {
  return (
    STORY_NARRATIONS[story.id] ?? [
      { mood: 'announce', text: `${story.title}. ${EPISODE_ONE[story.language]}` },
      { mood: 'warm', text: story.synopsis },
    ]
  );
}

export type SubtitleCue = {
  text: string;
  start: number;
  end: number;
};

export function splitSentences(text: string): string[] {
  const parts = text.match(/[^.!?。！？]+[.!?。！？…"”’」』]*/g) ?? [text];
  return parts.map((part) => part.trim()).filter(Boolean);
}

/**
 * Subtitle cues for the audio being played: the server narration's own cues,
 * else timings measured for the bundled audio, else the narration spread across
 * the duration by character count.
 */
export function subtitleCues(story: Story, duration: number, remoteCues?: SubtitleCue[]): SubtitleCue[] {
  if (remoteCues) {
    return remoteCues;
  }
  const measured = STORY_SUBTITLES[story.id];
  if (measured) {
    return measured;
  }
  if (!(duration > 0)) {
    return [];
  }
  const lines = narrationBeats(story).flatMap((beat) => splitSentences(stripVocalTags(beat.text)));
  const total = lines.reduce((sum, line) => sum + line.length, 0);
  let cursor = 0;
  return lines.map((text) => {
    const start = cursor;
    cursor += (text.length / total) * duration;
    return { text, start, end: cursor };
  });
}

export function subtitleAt(cues: SubtitleCue[], time: number): string | null {
  const cue = cues.find((item) => time >= item.start && time < item.end) ?? cues[cues.length - 1];
  return cue?.text ?? null;
}
