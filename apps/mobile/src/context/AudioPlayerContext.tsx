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
import { usePlaybackHistory } from '@/context/PlaybackHistoryContext';
import { STORY_AUDIO } from '@/data/audioSources';
import { getStoryById, type Story } from '@/data/stories';
import { VOICE_ADS, type VoiceAd } from '@/data/voiceAds';
import type { RemoteNarration } from '@/services/narrationService';
import { recordPlay } from '@/services/popularityService';

export type PlaybackPhase = 'ad' | 'story' | 'ended';

/** Episodes to have the server prepare beyond the one being played. */
const PREFETCH_AHEAD = 2;
/** Chance that a voice ad plays before an episode, with at least AD_MIN_GAP_MS between ads. */
const AD_CHANCE = 0.35;
const AD_MIN_GAP_MS = 10 * 60_000;

function pickAd(story: Story): VoiceAd | null {
  const matching = VOICE_ADS.filter((ad) => ad.language === story.language);
  const pool = matching.length > 0 ? matching : VOICE_ADS.filter((ad) => ad.language === 'English');
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

type SessionState = {
  storyId: string;
  episode: number;
  /** Title of a generated episode; null for Episode 1. */
  episodeTitle: string | null;
  /** Server audio being played, or null when playing the bundled Episode 1. */
  narration: RemoteNarration | null;
  /** Voice ad playing before `episode`; set only in the 'ad' phase. */
  ad: VoiceAd | null;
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
  ad: VoiceAd | null;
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
  const { markCompleted } = usePlaybackHistory();
  /** Set when the player is created, so no ad plays in the first minutes of a session. */
  const lastAdAtRef = useRef(0);
  const lockScreenActiveRef = useRef(false);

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

  /** Lock-screen controls keep Android playing in the background (it stops after ~3 minutes without them). */
  const showOnLockScreen = useCallback((player: AudioPlayer, title: string, artist: string) => {
    const metadata = { title, artist, albumTitle: 'Biboy Stories' };
    if (lockScreenActiveRef.current) {
      player.updateLockScreenMetadata(metadata);
    } else {
      player.setActiveForLockScreen(true, metadata);
      lockScreenActiveRef.current = true;
    }
  }, []);

  const playEpisode = useCallback(
    (storyId: string, episode: number, options?: { expanded?: boolean; allowAd?: boolean }) => {
      const player = playerRef.current;
      const story = getStoryById(storyId);
      if (!player || !story) {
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
      const expanded = options?.expanded ?? true;
      const ad =
        options?.allowAd && Date.now() - lastAdAtRef.current >= AD_MIN_GAP_MS && Math.random() < AD_CHANCE
          ? pickAd(story)
          : null;
      if (ad) {
        lastAdAtRef.current = Date.now();
        commit({
          storyId,
          episode,
          episodeTitle,
          narration: null,
          ad,
          phase: 'ad',
          playing: true,
          expanded,
          currentTime: 0,
          duration: 0,
        });
        player.replace(ad.source);
        player.play();
        showOnLockScreen(player, 'Advertisement', `${story.title} continues after this message`);
        return true;
      }
      commit({
        storyId,
        episode,
        episodeTitle,
        narration,
        ad: null,
        phase: 'story',
        playing: true,
        expanded,
        currentTime: 0,
        duration: 0,
      });
      player.replace(source);
      player.play();
      showOnLockScreen(player, episodeTitle ? `${story.title}: ${episodeTitle}` : story.title, `Episode ${episode}`);
      prefetchAfter(storyId, episode);
      recordPlay(storyId, episode);
      return true;
    },
    [commit, getEpisodes, prefetchAfter, showOnLockScreen],
  );
  const playEpisodeRef = useRef(playEpisode);
  const markCompletedRef = useRef(markCompleted);
  useEffect(() => {
    playEpisodeRef.current = playEpisode;
    markCompletedRef.current = markCompleted;
  }, [markCompleted, playEpisode]);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    });

    const player = createAudioPlayer(null, { updateInterval: 250, keepAudioSessionActive: true });
    playerRef.current = player;
    lastAdAtRef.current = Date.now();
    const subscription = player.addListener('playbackStatusUpdate', (status) => {
      const current = sessionRef.current;
      if (!current || current.phase === 'ended') {
        return;
      }

      if (status.didJustFinish) {
        if (current.phase === 'ad') {
          if (playEpisodeRef.current(current.storyId, current.episode, { expanded: current.expanded })) {
            return;
          }
        } else {
          markCompletedRef.current(current.storyId, current.episode);
          const next = { expanded: current.expanded, allowAd: true };
          if (playEpisodeRef.current(current.storyId, current.episode + 1, next)) {
            return;
          }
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
    const player = playerRef.current;
    player?.pause();
    if (player && lockScreenActiveRef.current) {
      player.setActiveForLockScreen(false);
      lockScreenActiveRef.current = false;
    }
    commit(null);
  }, [commit]);

  const story = session ? (getStoryById(session.storyId) ?? null) : null;

  const value = useMemo<AudioPlayerContextValue>(
    () => ({
      story,
      episode: session?.episode ?? 1,
      episodeTitle: session?.episodeTitle ?? null,
      narration: session?.narration ?? null,
      ad: session?.ad ?? null,
      phase: session?.phase ?? null,
      playing: session?.playing ?? false,
      expanded: session?.expanded ?? false,
      currentTime: session?.currentTime ?? 0,
      duration: session?.duration ?? 0,
      playStory,
      playEpisode: (storyId: string, episode: number) => playEpisode(storyId, episode, { allowAd: true }),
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
