import { useCallback } from 'react';

import { useAds } from '@/context/AdsContext';
import { useAudioPlayerSession } from '@/context/AudioPlayerContext';

export function usePlayStoryWithAds(): (storyId: string) => void {
  const { runAfterInterstitial } = useAds();
  const { playStory, playing, togglePlay } = useAudioPlayerSession();

  return useCallback(
    (storyId: string) => {
      runAfterInterstitial(
        () => playStory(storyId),
        () => {
          if (playing) {
            togglePlay();
          }
        },
      );
    },
    [playStory, playing, runAfterInterstitial, togglePlay],
  );
}
