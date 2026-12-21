import 'react-native-url-polyfill/auto';

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { WaitlistProvider } from '@/context/WaitlistContext';
import { colors } from '@/theme';

export default function RootLayout() {
  return (
    <WaitlistProvider>
      <StatusBar style="light" />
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
    </WaitlistProvider>
  );
}
