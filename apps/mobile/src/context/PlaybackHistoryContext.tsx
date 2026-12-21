import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

const STORAGE_KEY = 'biboystories.completed_episodes';

type PlaybackHistoryValue = {
  /** Episode numbers listened to the end, per story. */
  completed: Record<string, number[]>;
  markCompleted: (storyId: string, episode: number) => void;
};

const PlaybackHistoryContext = createContext<PlaybackHistoryValue | null>(null);

export function PlaybackHistoryProvider({ children }: { children: ReactNode }) {
  const [completed, setCompleted] = useState<Record<string, number[]>>({});
  const completedRef = useRef(completed);

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          completedRef.current = { ...(JSON.parse(raw) as Record<string, number[]>), ...completedRef.current };
          setCompleted(completedRef.current);
        }
      })
      .catch(() => undefined);
  }, []);

  const markCompleted = useCallback((storyId: string, episode: number) => {
    const current = completedRef.current[storyId] ?? [];
    if (current.includes(episode)) {
      return;
    }
    completedRef.current = { ...completedRef.current, [storyId]: [...current, episode] };
    setCompleted(completedRef.current);
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(completedRef.current)).catch(() => undefined);
  }, []);

  const value = useMemo(() => ({ completed, markCompleted }), [completed, markCompleted]);
  return <PlaybackHistoryContext.Provider value={value}>{children}</PlaybackHistoryContext.Provider>;
}

export function usePlaybackHistory(): PlaybackHistoryValue {
  const value = useContext(PlaybackHistoryContext);
  if (!value) {
    throw new Error('usePlaybackHistory must be used within PlaybackHistoryProvider');
  }
  return value;
}
