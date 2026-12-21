import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useWaitlist } from '@/context/WaitlistContext';
import { colors, radii } from '@/theme';

function TabIcon({ label, color }: { label: string; color: string }) {
  return <Text style={{ color, fontSize: 16, fontWeight: '700' }}>{label}</Text>;
}

function VideoTabIcon({ color, showSoon }: { color: string; showSoon: boolean }) {
  return (
    <View style={styles.videoIconWrap}>
      <TabIcon label="▣" color={color} />
      {showSoon ? (
        <View style={styles.soonPill} accessibilityElementsHidden>
          <Text style={styles.soonLabel}>SOON</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function TabsLayout() {
  const { status } = useWaitlist();
  const insets = useSafeAreaInsets();
  const showSoon = status !== 'live';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: 72 + insets.bottom,
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom, 8),
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarAllowFontScaling: false,
        tabBarLabelStyle: {
          fontSize: 12,
          lineHeight: 16,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarAccessibilityLabel: 'Home feed of audio and text stories',
          tabBarIcon: ({ color }) => <TabIcon label="⌂" color={String(color)} />,
        }}
      />
      <Tabs.Screen
        name="video"
        options={{
          title: 'Video',
          tabBarAccessibilityLabel: showSoon ? 'Video Stories, coming soon' : 'Video Stories',
          tabBarIcon: ({ color }) => <VideoTabIcon color={String(color)} showSoon={showSoon} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarAccessibilityLabel: 'Settings',
          tabBarIcon: ({ color }) => <TabIcon label="⚙" color={String(color)} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  videoIconWrap: {
    width: 44,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soonPill: {
    position: 'absolute',
    top: -8,
    right: -18,
    backgroundColor: colors.accent,
    borderRadius: radii.pill,
    paddingHorizontal: 5,
    paddingVertical: 1,
    minWidth: 34,
    alignItems: 'center',
  },
  soonLabel: {
    color: colors.background,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});
