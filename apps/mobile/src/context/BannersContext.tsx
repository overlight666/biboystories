import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { fetchBanners, loadCachedBanners, type BannerUrls } from '@/services/bannerService';

const BannersContext = createContext<BannerUrls>({});

/** Story banner image URLs from the API; new banners appear as the server draws them. */
export function BannersProvider({ children }: { children: ReactNode }) {
  const [banners, setBanners] = useState<BannerUrls>({});

  useEffect(() => {
    let cancelled = false;
    let loadedRemote = false;
    const refresh = async () => {
      const remote = await fetchBanners();
      if (!cancelled && remote) {
        loadedRemote = true;
        setBanners(remote);
      }
    };
    void loadCachedBanners().then((cached) => {
      if (!cancelled && !loadedRemote) {
        setBanners(cached);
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

  return <BannersContext.Provider value={banners}>{children}</BannersContext.Provider>;
}

export function useStoryBannerUrl(storyId: string): string | undefined {
  return useContext(BannersContext)[storyId];
}
