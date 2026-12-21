import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StoryBanner } from '@/components/StoryBanner';
import { useAudioPlayerSession } from '@/context/AudioPlayerContext';
import { subtitleAt, subtitleCues } from '@/data/narration';
import { colors, radii, spacing } from '@/theme';

export function MiniAudioPlayer() {
  const { story, episode, narration, ad, playing, expanded, phase, currentTime, duration, togglePlay, expand, close } =
    useAudioPlayerSession();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const cues = useMemo(
    () => (ad ? ad.subtitles : story ? subtitleCues(story, duration, narration?.subtitles) : []),
    [ad, duration, narration, story],
  );

  if (!story || expanded) {
    return null;
  }

  const onTabs = pathname === '/' || pathname === '/video' || pathname === '/settings';
  const bottom = onTabs ? 72 + insets.bottom : insets.bottom;
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const status =
    phase === 'ad'
      ? `Ad · Episode ${episode} starts in ${Math.max(0, Math.ceil(duration - currentTime))}s`
      : phase === 'ended'
        ? `Episode ${episode} finished`
        : (subtitleAt(cues, currentTime) ?? `Now playing · Episode ${episode}`);

  return (
    <View style={[styles.wrap, { bottom }]}>
      <Pressable
        onPress={expand}
        accessibilityRole="button"
        accessibilityLabel={`Maximize player for ${story.title}`}
        style={styles.card}
      >
        <StoryBanner story={story} compact style={styles.thumb} />
        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={1}>
            {story.title}
          </Text>
          <Text style={styles.status} numberOfLines={1}>
            {status}
          </Text>
        </View>
        <Pressable
          onPress={togglePlay}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : phase === 'ended' ? 'Replay' : 'Play'}
          style={({ pressed }) => [styles.action, styles.primary, pressed && styles.pressed]}
        >
          <Text style={styles.primaryGlyph}>{playing ? '❚❚' : phase === 'ended' ? '↻' : '▶'}</Text>
        </Pressable>
        <Pressable
          onPress={expand}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Maximize player"
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Text style={styles.glyph}>⤢</Text>
        </Pressable>
        <Pressable
          onPress={close}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Close player"
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Text style={styles.glyph}>✕</Text>
        </Pressable>
        <View style={styles.track} pointerEvents="none">
          <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </Pressable>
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceRaised,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.sm,
    paddingRight: spacing.md,
    overflow: 'hidden',
  },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: radii.md,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  status: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  action: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  primaryGlyph: {
    color: colors.background,
    fontSize: 13,
    fontWeight: '900',
  },
  glyph: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    backgroundColor: colors.border,
  },
  fill: {
    height: 2,
    backgroundColor: colors.accent,
  },
  pressed: {
    opacity: 0.8,
  },
});
