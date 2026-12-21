import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAudioPlayerSession } from '@/context/AudioPlayerContext';

const MINI_PLAYER_HEIGHT = 86;
const TAB_BAR_HEIGHT = 72;

export function useMiniPlayerInset(): number {
  const { story } = useAudioPlayerSession();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  if (!story) {
    return 0;
  }
  const onTabs = pathname === '/' || pathname === '/video' || pathname === '/settings';
  return MINI_PLAYER_HEIGHT + (onTabs ? TAB_BAR_HEIGHT + insets.bottom : insets.bottom);
}
