import 'react-native-url-polyfill/auto';

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';

import { ExpandedAudioPlayer } from '@/components/ExpandedAudioPlayer';
import { MiniAudioPlayer } from '@/components/MiniAudioPlayer';
import { AdsProvider } from '@/context/AdsContext';
import { AudioPlayerProvider } from '@/context/AudioPlayerContext';
import { BannersProvider } from '@/context/BannersContext';
import { EpisodesProvider } from '@/context/EpisodesContext';
import { LanguagePreferencesProvider } from '@/context/LanguagePreferencesContext';
import { NarrationsProvider } from '@/context/NarrationsContext';
import { PlaybackHistoryProvider } from '@/context/PlaybackHistoryContext';
import { StoriesProvider } from '@/context/StoriesContext';
import { WaitlistProvider } from '@/context/WaitlistContext';
import { colors } from '@/theme';

export default function RootLayout() {
  return (
    <WaitlistProvider>
      <AdsProvider>
        <LanguagePreferencesProvider>
          <StoriesProvider>
            <BannersProvider>
              <NarrationsProvider>
                <EpisodesProvider>
                  <PlaybackHistoryProvider>
                    <AudioPlayerProvider>
                      <StatusBar style="light" />
                      <View style={{ flex: 1, backgroundColor: colors.background }}>
                        <Stack
                          screenOptions={{
                            headerStyle: { backgroundColor: colors.background },
                            headerTintColor: colors.text,
                            headerShadowVisible: false,
                            contentStyle: { backgroundColor: colors.background },
                          }}
                        >
                          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                          <Stack.Screen name="story/[id]" options={{ title: 'Story' }} />
                        </Stack>
                        <MiniAudioPlayer />
                        <ExpandedAudioPlayer />
                      </View>
                    </AudioPlayerProvider>
                  </PlaybackHistoryProvider>
                </EpisodesProvider>
              </NarrationsProvider>
            </BannersProvider>
          </StoriesProvider>
        </LanguagePreferencesProvider>
      </AdsProvider>
    </WaitlistProvider>
  );
}
