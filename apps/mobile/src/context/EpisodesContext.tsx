import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import {
  EMPTY_EPISODES,
  fetchEpisodes,
  loadCachedEpisodes,
  requestEpisodes,
  type StoryEpisodes,
} from '@/services/episodeService';

/** How often to re-check a story while the server is writing its episodes. */
const POLL_MS = 10_000;

type EpisodesContextValue = {
  byStory: Record<string, StoryEpisodes>;
  /** Latest known episodes for a story, readable from callbacks without re-rendering. */
  getEpisodes: (storyId: string) => StoryEpisodes;
  refresh: (storyId: string) => Promise<StoryEpisodes>;
  request: (storyId: string, through: number) => Promise<StoryEpisodes>;
};

const EpisodesContext = createContext<EpisodesContextValue | null>(null);

export function EpisodesProvider({ children }: { children: ReactNode }) {
  const [byStory, setByStory] = useState<Record<string, StoryEpisodes>>({});
  const byStoryRef = useRef(byStory);

  const store = useCallback((storyId: string, episodes: StoryEpisodes) => {
    byStoryRef.current = { ...byStoryRef.current, [storyId]: episodes };
    setByStory(byStoryRef.current);
    return episodes;
  }, []);

  const getEpisodes = useCallback((storyId: string) => byStoryRef.current[storyId] ?? EMPTY_EPISODES, []);

  const refresh = useCallback(
    async (storyId: string) => {
      if (!byStoryRef.current[storyId]) {
        const cached = await loadCachedEpisodes(storyId);
        if (cached && !byStoryRef.current[storyId]) {
          store(storyId, cached);
        }
      }
      const fresh = await fetchEpisodes(storyId);
      return fresh ? store(storyId, fresh) : getEpisodes(storyId);
    },
    [getEpisodes, store],
  );

  const request = useCallback(
    async (storyId: string, through: number) => {
      const current = getEpisodes(storyId);
      if (through <= current.wantedThrough && through <= current.newestReady) {
        return current;
      }
      const fresh = await requestEpisodes(storyId, through);
      return fresh ? store(storyId, fresh) : current;
    },
    [getEpisodes, store],
  );

  const value = useMemo(() => ({ byStory, getEpisodes, refresh, request }), [byStory, getEpisodes, refresh, request]);
  return <EpisodesContext.Provider value={value}>{children}</EpisodesContext.Provider>;
}

export function useEpisodes(): EpisodesContextValue {
  const value = useContext(EpisodesContext);
  if (!value) {
    throw new Error('useEpisodes must be used within EpisodesProvider');
  }
  return value;
}

/** Episodes for one story, refreshed on mount and polled while the server is writing them. */
export function useStoryEpisodes(storyId: string): StoryEpisodes {
  const { byStory, refresh } = useEpisodes();
  const episodes = byStory[storyId] ?? EMPTY_EPISODES;

  useEffect(() => {
    void refresh(storyId);
  }, [refresh, storyId]);

  useEffect(() => {
    if (!episodes.generating) {
      return;
    }
    const timer = setInterval(() => void refresh(storyId), POLL_MS);
    return () => clearInterval(timer);
  }, [episodes.generating, refresh, storyId]);

  return episodes;
}
