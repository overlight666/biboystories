import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ButtonLabel } from '@/components/ButtonLabel';
import { useActiveVoiceAd, useAudioPlayerSession } from '@/context/AudioPlayerContext';
import { colors, radii, spacing } from '@/theme';

export function MiniAudioPlayer() {
  const { story, playing, expanded, phase, togglePlay, expand, close } = useAudioPlayerSession();
  const ad = useActiveVoiceAd();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();

  if (!story || expanded) {
    return null;
  }

  const onTabs = pathname === '/' || pathname === '/video' || pathname === '/settings';
  const bottom = onTabs ? 72 + insets.bottom : insets.bottom;

  return (
    <View
      style={[styles.wrap, { bottom }]}
      accessibilityRole="summary"
      accessibilityLabel={
        ad
          ? `Minimized player. Advertisement playing before ${story.title}`
          : `Minimized player for ${story.title}`
      }
    >
      <View style={styles.card}>
        {ad ? (
          <View style={styles.adRow}>
            <Text style={styles.adBadge}>AD</Text>
            <Text style={styles.adLabel}>Advertisement · voice ad</Text>
          </View>
        ) : (
          <Text style={styles.kicker}>{phase === 'ended' ? 'Finished' : 'Now playing'}</Text>
        )}
        <Text style={styles.title} numberOfLines={1}>
          {story.title}
        </Text>
        <View style={styles.actions}>
          <Pressable
            onPress={togglePlay}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause' : 'Play'}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          >
            <ButtonLabel style={styles.actionLabel}>{playing ? 'Pause' : 'Play'}</ButtonLabel>
          </Pressable>
          <Pressable
            onPress={expand}
            accessibilityRole="button"
            accessibilityLabel="Expand player"
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          >
            <ButtonLabel style={styles.actionLabel}>Expand</ButtonLabel>
          </Pressable>
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close player"
            style={({ pressed }) => [styles.action, styles.close, pressed && styles.pressed]}
          >
            <ButtonLabel style={styles.closeLabel}>Close</ButtonLabel>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    zIndex: 20,
  },
  card: {
    backgroundColor: colors.surfaceRaised,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 4,
  },
  adRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  adBadge: {
    color: colors.background,
    backgroundColor: colors.coral,
    overflow: 'hidden',
    borderRadius: radii.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
    fontSize: 11,
    fontWeight: '800',
  },
  adLabel: {
    color: colors.coral,
    fontSize: 12,
    fontWeight: '800',
  },
  kicker: {
    color: colors.success,
    fontSize: 11,
    fontWeight: '700',
  },
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: 2,
  },
  action: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 18,
  },
  close: {
    borderColor: colors.border,
  },
  closeLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.86,
  },
});
