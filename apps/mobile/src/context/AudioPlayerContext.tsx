import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { STORY_AUDIO, VOICE_AD_AUDIO } from '@/data/audioSources';
import { getStoryById, type Story } from '@/data/stories';
import { getVoiceAdCopy, type VoiceAdSlot } from '@/data/voiceAds';

export type PlaybackPhase = 'preroll' | 'story' | 'midroll' | 'ended';

type SessionState = {
  storyId: string;
  phase: PlaybackPhase;
  midrollPlayed: boolean;
  resumeAt: number;
  playing: boolean;
  expanded: boolean;
  currentTime: number;
  duration: number;
};

type AudioPlayerContextValue = {
  story: Story | null;
  phase: PlaybackPhase | null;
  playing: boolean;
  expanded: boolean;
  currentTime: number;
  duration: number;
  adSlot: VoiceAdSlot | null;
  playStory: (storyId: string) => void;
  togglePlay: () => void;
  expand: () => void;
  collapse: () => void;
  close: () => void;
};

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

function sourceFor(story: Story, phase: PlaybackPhase): number | null {
  if (phase === 'story' || phase === 'ended') {
    return STORY_AUDIO[story.id] ?? null;
  }
  const ads = VOICE_AD_AUDIO[story.language];
  return phase === 'midroll' ? ads.midroll : ads.preroll;
}

export function AudioPlayerProvider({ children }: { children: ReactNode }) {
  const playerRef = useRef<AudioPlayer | null>(null);
  const sessionRef = useRef<SessionState | null>(null);
  const advancingRef = useRef(false);
  const [session, setSession] = useState<SessionState | null>(null);

  const commit = useCallback((next: SessionState | null) => {
    sessionRef.current = next;
    setSession(next);
  }, []);

  const loadAndPlay = useCallback(async (source: number, seekTo = 0) => {
    const player = playerRef.current;
    if (!player) {
      return;
    }
    player.replace(source);
    if (seekTo > 0) {
      try {
        await player.seekTo(seekTo);
      } catch {
        // Seek can fail before the new source is ready; playback still starts.
      }
    }
    player.play();
  }, []);

  const advance = useCallback(() => {
    const current = sessionRef.current;
    const player = playerRef.current;
    if (!current || !player || advancingRef.current) {
      return;
    }
    const story = getStoryById(current.storyId);
    if (!story) {
      return;
    }
    advancingRef.current = true;

    if (current.phase === 'preroll') {
      const source = sourceFor(story, 'story');
      commit({
        ...current,
        phase: 'story',
        playing: true,
        currentTime: 0,
        duration: 0,
        resumeAt: 0,
      });
      if (source != null) {
        void loadAndPlay(source, 0).finally(() => {
          advancingRef.current = false;
        });
        return;
      }
    }

    if (current.phase === 'midroll') {
      const source = sourceFor(story, 'story');
      const resumeAt = current.resumeAt;
      commit({
        ...current,
        phase: 'story',
        midrollPlayed: true,
        playing: true,
        currentTime: resumeAt,
      });
      if (source != null) {
        void loadAndPlay(source, resumeAt).finally(() => {
          advancingRef.current = false;
        });
        return;
      }
    }

    commit({
      ...current,
      phase: 'ended',
      playing: false,
    });
    player.pause();
    advancingRef.current = false;
  }, [commit, loadAndPlay]);

  const startMidroll = useCallback(
    (resumeAt: number) => {
      const current = sessionRef.current;
      const player = playerRef.current;
      if (!current || !player || current.phase !== 'story' || current.midrollPlayed) {
        return;
      }
      const story = getStoryById(current.storyId);
      if (!story) {
        return;
      }
      const source = sourceFor(story, 'midroll');
      player.pause();
      commit({
        ...current,
        phase: 'midroll',
        midrollPlayed: true,
        resumeAt,
        playing: true,
        currentTime: 0,
        duration: 0,
      });
      if (source != null) {
        void loadAndPlay(source, 0);
      }
    },
    [commit, loadAndPlay],
  );

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    });

    const player = createAudioPlayer(null, { updateInterval: 250 });
    playerRef.current = player;
    const subscription = player.addListener('playbackStatusUpdate', (status) => {
      const current = sessionRef.current;
      if (!current || current.phase === 'ended') {
        return;
      }

      const next: SessionState = {
        ...current,
        playing: status.playing,
        currentTime: status.currentTime,
        duration: status.duration,
      };
      sessionRef.current = next;
      setSession(next);

      if (
        current.phase === 'story' &&
        !current.midrollPlayed &&
        status.duration > 6 &&
        status.currentTime >= Math.min(8, status.duration * 0.45) &&
        status.playing
      ) {
        startMidroll(status.currentTime);
        return;
      }

      if (
        status.didJustFinish &&
        status.duration > 0 &&
        status.currentTime >= Math.max(0, status.duration - 0.4)
      ) {
        advance();
      }
    });

    return () => {
      subscription.remove();
      player.release();
      playerRef.current = null;
    };
  }, [advance, startMidroll]);

  const playStory = useCallback(
    (storyId: string) => {
      const story = getStoryById(storyId);
      const source = story ? sourceFor(story, 'preroll') : null;
      if (!story || source == null) {
        return;
      }
      advancingRef.current = false;
      commit({
        storyId,
        phase: 'preroll',
        midrollPlayed: false,
        resumeAt: 0,
        playing: true,
        expanded: true,
        currentTime: 0,
        duration: 0,
      });
      void loadAndPlay(source, 0);
    },
    [commit, loadAndPlay],
  );

  const togglePlay = useCallback(() => {
    const current = sessionRef.current;
    const player = playerRef.current;
    if (!current || !player) {
      return;
    }
    if (current.phase === 'ended') {
      playStory(current.storyId);
      return;
    }
    if (current.playing) {
      player.pause();
      commit({ ...current, playing: false });
      return;
    }
    player.play();
    commit({ ...current, playing: true });
  }, [commit, playStory]);

  const expand = useCallback(() => {
    const current = sessionRef.current;
    if (current) {
      commit({ ...current, expanded: true });
    }
  }, [commit]);

  const collapse = useCallback(() => {
    const current = sessionRef.current;
    if (current) {
      commit({ ...current, expanded: false });
    }
  }, [commit]);

  const close = useCallback(() => {
    playerRef.current?.pause();
    advancingRef.current = false;
    commit(null);
  }, [commit]);

  const story = session ? (getStoryById(session.storyId) ?? null) : null;
  const adSlot: VoiceAdSlot | null =
    session?.phase === 'preroll' ? 'preroll' : session?.phase === 'midroll' ? 'midroll' : null;

  const value = useMemo<AudioPlayerContextValue>(
    () => ({
      story,
      phase: session?.phase ?? null,
      playing: session?.playing ?? false,
      expanded: session?.expanded ?? false,
      currentTime: session?.currentTime ?? 0,
      duration: session?.duration ?? 0,
      adSlot,
      playStory,
      togglePlay,
      expand,
      collapse,
      close,
    }),
    [adSlot, close, collapse, expand, playStory, session, story, togglePlay],
  );

  return <AudioPlayerContext.Provider value={value}>{children}</AudioPlayerContext.Provider>;
}

export function useAudioPlayerSession(): AudioPlayerContextValue {
  const value = useContext(AudioPlayerContext);
  if (!value) {
    throw new Error('useAudioPlayerSession must be used within AudioPlayerProvider');
  }
  return value;
}

export function useActiveVoiceAd() {
  const { story, adSlot } = useAudioPlayerSession();
  if (!story || !adSlot) {
    return null;
  }
  return getVoiceAdCopy(story.language, adSlot);
}
