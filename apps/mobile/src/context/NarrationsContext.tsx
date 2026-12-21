import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { fetchRemoteNarrations, loadCachedNarrations, type RemoteNarration } from '@/services/narrationService';

const NarrationsContext = createContext<Record<string, RemoteNarration>>({});

/** Server-generated narrations keyed by story id; stories without one use the bundled audio. */
export function NarrationsProvider({ children }: { children: ReactNode }) {
  const [narrations, setNarrations] = useState<Record<string, RemoteNarration>>({});

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      const remote = await fetchRemoteNarrations();
      if (!cancelled && remote) {
        setNarrations(remote);
      }
    };
    void loadCachedNarrations().then((cached) => {
      if (!cancelled) {
        setNarrations((current) => (Object.keys(current).length > 0 ? current : cached));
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

  return <NarrationsContext.Provider value={narrations}>{children}</NarrationsContext.Provider>;
}

export function useRemoteNarrations(): Record<string, RemoteNarration> {
  return useContext(NarrationsContext);
}
