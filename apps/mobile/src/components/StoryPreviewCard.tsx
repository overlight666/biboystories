import { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing } from '@/theme';

export function StoryPreviewCard() {
  const [pulse] = useState(() => new Animated.Value(0.55));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1600,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0.55,
          duration: 1600,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [pulse]);

  return (
    <View
      style={styles.frame}
      accessibilityRole="image"
      accessibilityLabel="Static 9 by 16 Video Stories preview card. Playback is not available yet."
    >
      <View style={styles.card}>
        <Animated.View style={[styles.glow, { opacity: pulse }]} />
        <Text style={styles.badge}>SOON</Text>
        <Text style={styles.kicker}>Preview card</Text>
        <Text style={styles.title}>Episode 1{'\n'}storyboard</Text>
        <Text style={styles.note}>
          This is a static preview. Video playback is not available in this version.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignItems: 'center',
  },
  card: {
    width: 196,
    aspectRatio: 9 / 16,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    padding: spacing.lg,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  glow: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.accentSoft,
  },
  badge: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    color: colors.background,
    backgroundColor: colors.accent,
    overflow: 'hidden',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  kicker: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 28,
  },
  note: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    marginTop: spacing.sm,
  },
});
