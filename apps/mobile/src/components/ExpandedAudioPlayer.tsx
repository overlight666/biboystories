import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ButtonLabel } from '@/components/ButtonLabel';
import { useActiveVoiceAd, useAudioPlayerSession } from '@/context/AudioPlayerContext';
import { colors, radii, spacing } from '@/theme';

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function ExpandedAudioPlayer() {
  const { story, playing, expanded, phase, currentTime, duration, togglePlay, collapse, close } =
    useAudioPlayerSession();
  const ad = useActiveVoiceAd();
  const insets = useSafeAreaInsets();

  if (!story || !expanded) {
    return null;
  }

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <View style={[styles.overlay, { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg }]}>
      <View style={styles.card}>
        {ad ? (
          <View style={styles.adBanner} accessibilityRole="text" accessibilityLabel="Advertisement. Voice ad playing.">
            <Text style={styles.adBadge}>AD</Text>
            <Text style={styles.adHeading}>{ad.heading}</Text>
            <Text style={styles.adCopy}>{ad.transcript}</Text>
            <Text style={styles.adNote}>This spoken break is an advertisement. It is not part of the story.</Text>
          </View>
        ) : (
          <Text style={styles.kicker}>{phase === 'ended' ? 'Episode finished' : 'Audio episode'}</Text>
        )}
        <Text style={styles.title}>{story.title}</Text>
        <Text style={styles.meta}>
          {story.language} · {story.genre} · {story.episodeCount} episodes
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
        <Text style={styles.time}>
          {formatTime(currentTime)} / {formatTime(duration)}
        </Text>
        <Pressable
          onPress={togglePlay}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
        >
          <ButtonLabel style={styles.primaryLabel}>{playing ? 'Pause' : phase === 'ended' ? 'Replay' : 'Play'}</ButtonLabel>
        </Pressable>
        <View style={styles.row}>
          <Pressable
            onPress={collapse}
            accessibilityRole="button"
            accessibilityLabel="Minimize player"
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          >
            <ButtonLabel style={styles.secondaryLabel}>Minimize</ButtonLabel>
          </Pressable>
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close player"
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          >
            <ButtonLabel style={styles.secondaryLabel}>Close</ButtonLabel>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(11, 11, 15, 0.94)',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    zIndex: 30,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  adBanner: {
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    borderColor: colors.coral,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  adBadge: {
    alignSelf: 'flex-start',
    color: colors.background,
    backgroundColor: colors.coral,
    overflow: 'hidden',
    borderRadius: radii.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 12,
    fontWeight: '800',
  },
  adHeading: {
    color: colors.coral,
    fontSize: 18,
    fontWeight: '800',
  },
  adCopy: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
  },
  adNote: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  kicker: {
    color: colors.success,
    fontSize: 12,
    fontWeight: '800',
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
  },
  meta: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '700',
  },
  track: {
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    backgroundColor: colors.accent,
  },
  time: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  primary: {
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryLabel: {
    color: colors.background,
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 22,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  secondary: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.86,
  },
});
