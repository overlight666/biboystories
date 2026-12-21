import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  getVideoStoriesStatus,
  getWaitlistSnapshot,
  incrementSessionCount,
  optInWithEmail,
  optInWithPush,
  savePreferredGenres,
  toggleStoryUpvote,
  unsubscribeFromWaitlist,
  type OptInResult,
  type VideoStoriesStatus,
  type WaitlistSnapshot,
} from '@/services/videoWaitlistService';

type WaitlistContextValue = {
  ready: boolean;
  status: VideoStoriesStatus;
  snapshot: WaitlistSnapshot | null;
  showEmailFallback: boolean;
  refresh: () => Promise<void>;
  notifyWithPush: (source: string) => Promise<OptInResult>;
  notifyWithEmail: (email: string, source: string) => Promise<OptInResult>;
  voteGenres: (genres: string[]) => Promise<void>;
  toggleUpvote: (storyId: string) => Promise<void>;
  unsubscribe: () => Promise<void>;
};

const WaitlistContext = createContext<WaitlistContextValue | null>(null);

export function WaitlistProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<VideoStoriesStatus>('coming_soon');
  const [snapshot, setSnapshot] = useState<WaitlistSnapshot | null>(null);
  const [showEmailFallback, setShowEmailFallback] = useState(false);

  const refresh = useCallback(async () => {
    const [nextStatus, nextSnapshot] = await Promise.all([
      getVideoStoriesStatus(),
      getWaitlistSnapshot(),
    ]);
    setStatus(nextStatus);
    setSnapshot(nextSnapshot);
    setReady(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await incrementSessionCount();
      if (!cancelled) {
        await refresh();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  const notifyWithPush = useCallback(
    async (source: string) => {
      const result = await optInWithPush(source);
      if (result.status === 'denied') {
        setShowEmailFallback(true);
      }
      await refresh();
      return result;
    },
    [refresh],
  );

  const notifyWithEmail = useCallback(
    async (email: string, source: string) => {
      const result = await optInWithEmail(email, source);
      if (result.status === 'subscribed') {
        setShowEmailFallback(false);
      }
      await refresh();
      return result;
    },
    [refresh],
  );

  const voteGenres = useCallback(
    async (genres: string[]) => {
      await savePreferredGenres(genres);
      await refresh();
    },
    [refresh],
  );

  const toggleUpvote = useCallback(
    async (storyId: string) => {
      await toggleStoryUpvote(storyId);
      await refresh();
    },
    [refresh],
  );

  const unsubscribe = useCallback(async () => {
    await unsubscribeFromWaitlist();
    setShowEmailFallback(false);
    await refresh();
  }, [refresh]);

  const value = useMemo<WaitlistContextValue>(
    () => ({
      ready,
      status,
      snapshot,
      showEmailFallback,
      refresh,
      notifyWithPush,
      notifyWithEmail,
      voteGenres,
      toggleUpvote,
      unsubscribe,
    }),
    [
      ready,
      status,
      snapshot,
      showEmailFallback,
      refresh,
      notifyWithPush,
      notifyWithEmail,
      voteGenres,
      toggleUpvote,
      unsubscribe,
    ],
  );

  return <WaitlistContext.Provider value={value}>{children}</WaitlistContext.Provider>;
}

export function useWaitlist(): WaitlistContextValue {
  const value = useContext(WaitlistContext);
  if (!value) {
    throw new Error('useWaitlist must be used within WaitlistProvider');
  }
  return value;
}
