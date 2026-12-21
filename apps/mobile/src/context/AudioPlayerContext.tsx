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

import { useEpisodes } from '@/context/EpisodesContext';
import { useRemoteNarrations } from '@/context/NarrationsContext';
import { STORY_AUDIO } from '@/data/audioSources';
import { getStoryById, type Story } from '@/data/stories';
import type { RemoteNarration } from '@/services/narrationService';

export type PlaybackPhase = 'story' | 'ended';

/** Episodes to have the server prepare beyond the one being played. */
const PREFETCH_AHEAD = 2;

type SessionState = {
  storyId: string;
  episode: number;
  /** Title of a generated episode; null for Episode 1. */
  episodeTitle: string | null;
  /** Server audio being played, or null when playing the bundled Episode 1. */
  narration: RemoteNarration | null;
  phase: PlaybackPhase;
  playing: boolean;
  expanded: boolean;
  currentTime: number;
  duration: number;
};

type AudioPlayerContextValue = {
  story: Story | null;
  episode: number;
  episodeTitle: string | null;
  narration: RemoteNarration | null;
  phase: PlaybackPhase | null;
  playing: boolean;
  expanded: boolean;
  currentTime: number;
  duration: number;
  playStory: (storyId: string) => void;
  /** Plays an episode that's ready; returns false when it isn't. */
  playEpisode: (storyId: string, episode: number) => boolean;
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
  const { getEpisodes, request } = useEpisodes();

  const commit = useCallback((next: SessionState | null) => {
    sessionRef.current = next;
    setSession(next);
  }, []);

  const prefetchAfter = useCallback(
    (storyId: string, episode: number) => {
      const count = getStoryById(storyId)?.episodeCount ?? 0;
      const through = Math.min(count, episode + PREFETCH_AHEAD);
      if (through > episode) {
        void request(storyId, through);
      }
    },
    [request],
  );

  const playEpisode = useCallback(
    (storyId: string, episode: number, options?: { expanded?: boolean }) => {
      const player = playerRef.current;
      if (!player || !getStoryById(storyId)) {
        return false;
      }
      let narration: RemoteNarration | null;
      let episodeTitle: string | null = null;
      let source: number | { uri: string } | undefined;
      if (episode === 1) {
        narration = remoteRef.current[storyId] ?? null;
        source = narration ? { uri: narration.uri } : STORY_AUDIO[storyId];
      } else {
        const generated = getEpisodes(storyId).episodes[episode];
        narration = generated ?? null;
        episodeTitle = generated?.title ?? null;
        source = generated ? { uri: generated.uri } : undefined;
      }
      if (source == null) {
        return false;
      }
      commit({
        storyId,
        episode,
        episodeTitle,
        narration,
        phase: 'story',
        playing: true,
        expanded: options?.expanded ?? true,
        currentTime: 0,
        duration: 0,
      });
      player.replace(source);
      player.play();
      prefetchAfter(storyId, episode);
      return true;
    },
    [commit, getEpisodes, prefetchAfter],
  );
  const playEpisodeRef = useRef(playEpisode);
  useEffect(() => {
    playEpisodeRef.current = playEpisode;
  }, [playEpisode]);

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
        if (playEpisodeRef.current(current.storyId, current.episode + 1, { expanded: current.expanded })) {
          return;
        }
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
      playEpisode(storyId, 1);
    },
    [playEpisode],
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
      episode: session?.episode ?? 1,
      episodeTitle: session?.episodeTitle ?? null,
      narration: session?.narration ?? null,
      phase: session?.phase ?? null,
      playing: session?.playing ?? false,
      expanded: session?.expanded ?? false,
      currentTime: session?.currentTime ?? 0,
      duration: session?.duration ?? 0,
      playStory,
      playEpisode: (storyId: string, episode: number) => playEpisode(storyId, episode),
      togglePlay,
      expand,
      collapse,
      close,
    }),
    [close, collapse, expand, playEpisode, playStory, session, story, togglePlay],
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
