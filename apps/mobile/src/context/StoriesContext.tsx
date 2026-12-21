import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { STORIES, setRemoteStories, type Story } from '@/data/stories';
import { fetchRemoteStories, loadCachedStories } from '@/services/storyService';

const StoriesContext = createContext<Story[]>(STORIES);

/** Bundled stories plus new ones from the server; the newest server stories come first. */
export function StoriesProvider({ children }: { children: ReactNode }) {
  const [stories, setStories] = useState<Story[]>(STORIES);

  useEffect(() => {
    let cancelled = false;
    let loadedRemote = false;
    const apply = (remote: Story[]) => {
      setRemoteStories(remote);
      setStories([...[...remote].reverse(), ...STORIES]);
    };
    const refresh = async () => {
      const remote = await fetchRemoteStories();
      if (!cancelled && remote) {
        loadedRemote = true;
        apply(remote);
      }
    };
    void loadCachedStories().then((cached) => {
      if (!cancelled && !loadedRemote && cached.length > 0) {
        apply(cached);
      }
    });
    void refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refresh();
      }
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);

  return <StoriesContext.Provider value={stories}>{children}</StoriesContext.Provider>;
}

export function useStories(): Story[] {
  return useContext(StoriesContext);
}
