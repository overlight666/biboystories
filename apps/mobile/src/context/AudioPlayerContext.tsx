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
import { AppState } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { useRemoteNarrations } from '@/context/NarrationsContext';
import { STORY_AUDIO } from '@/data/audioSources';
import { getStoryById, type Story } from '@/data/stories';
import type { RemoteNarration } from '@/services/narrationService';

export type PlaybackPhase = 'story' | 'ended';

type SessionState = {
  storyId: string;
  /** Server narration being played, or null when playing the bundled audio. */
  narration: RemoteNarration | null;
  phase: PlaybackPhase;
  playing: boolean;
  expanded: boolean;
  currentTime: number;
  duration: number;
};

type AudioPlayerContextValue = {
  story: Story | null;
  narration: RemoteNarration | null;
  phase: PlaybackPhase | null;
  playing: boolean;
  expanded: boolean;
  currentTime: number;
  duration: number;
  playStory: (storyId: string) => void;
  togglePlay: () => void;
  expand: () => void;
  collapse: () => void;
  close: () => void;
};

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

export function AudioPlayerProvider({ children }: { children: ReactNode }) {
  const playerRef = useRef<AudioPlayer | null>(null);
  const sessionRef = useRef<SessionState | null>(null);
  const [session, setSession] = useState<SessionState | null>(null);
  const remoteNarrations = useRemoteNarrations();
  const remoteRef = useRef(remoteNarrations);
  useEffect(() => {
    remoteRef.current = remoteNarrations;
  }, [remoteNarrations]);

  const commit = useCallback((next: SessionState | null) => {
    sessionRef.current = next;
    setSession(next);
  }, []);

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

      if (status.didJustFinish) {
        commit({
          ...current,
          phase: 'ended',
          playing: false,
          currentTime: status.duration || current.duration,
          duration: status.duration || current.duration,
        });
        return;
      }

      commit({
        ...current,
        playing: status.playing,
        currentTime: status.currentTime,
        duration: status.duration,
      });
    });

    return () => {
      subscription.remove();
      player.release();
      playerRef.current = null;
    };
  }, [commit]);

  const playStory = useCallback(
    (storyId: string) => {
      const player = playerRef.current;
      const narration = remoteRef.current[storyId] ?? null;
      const source = narration ? { uri: narration.uri } : STORY_AUDIO[storyId];
      if (!player || source == null || !getStoryById(storyId)) {
        return;
      }
      commit({
        storyId,
        narration,
        phase: 'story',
        playing: true,
        expanded: true,
        currentTime: 0,
        duration: 0,
      });
      player.replace(source);
      player.play();
    },
    [commit],
  );

  const togglePlay = useCallback(() => {
    const current = sessionRef.current;
    const player = playerRef.current;
    if (!current || !player) {
      return;
    }
    if (current.phase === 'ended') {
      commit({ ...current, phase: 'story', playing: true, currentTime: 0 });
      void player.seekTo(0).finally(() => player.play());
      return;
    }
    if (current.playing) {
      player.pause();
      commit({ ...current, playing: false });
      return;
    }
    player.play();
    commit({ ...current, playing: true });
  }, [commit]);

  const expand = useCallback(() => {
    const current = sessionRef.current;
    if (current) {
      commit({ ...current, expanded: true });
    }
  }, [commit]);

  const collapse = useCallback(() => {
    const current = sessionRef.current;
    if (current?.expanded) {
      commit({ ...current, expanded: false });
    }
  }, [commit]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        collapse();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [collapse]);

  const close = useCallback(() => {
    playerRef.current?.pause();
    commit(null);
  }, [commit]);

  const story = session ? (getStoryById(session.storyId) ?? null) : null;

  const value = useMemo<AudioPlayerContextValue>(
    () => ({
      story,
      narration: session?.narration ?? null,
      phase: session?.phase ?? null,
      playing: session?.playing ?? false,
      expanded: session?.expanded ?? false,
      currentTime: session?.currentTime ?? 0,
      duration: session?.duration ?? 0,
      playStory,
      togglePlay,
      expand,
      collapse,
      close,
    }),
    [close, collapse, expand, playStory, session, story, togglePlay],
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
