import { useEffect, useMemo, useState } from 'react';
import { BackHandler, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StoryBanner } from '@/components/StoryBanner';
import { useAudioPlayerSession } from '@/context/AudioPlayerContext';
import { subtitleAt, subtitleCues } from '@/data/narration';
import type { Story } from '@/data/stories';
import { STORY_VOICES } from '@/data/storyVoices';
import { colors, radii, spacing } from '@/theme';

/** Only Episode 1 has bundled audio; later episodes are listed as upcoming. */
const PLAYABLE_EPISODES = 1;
const CURRENT_EPISODE = 1;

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
  const { story, expanded } = useAudioPlayerSession();
  if (!story || !expanded) {
    return null;
  }
  return <PlayerScreen story={story} />;
}

function PlayerScreen({ story }: { story: Story }) {
  const { narration: remote, playing, phase, currentTime, duration, togglePlay, collapse, close } =
    useAudioPlayerSession();
  const insets = useSafeAreaInsets();
  const [episodesOpen, setEpisodesOpen] = useState(false);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (episodesOpen) {
        setEpisodesOpen(false);
      } else {
        collapse();
      }
      return true;
    });
    return () => {
      subscription.remove();
    };
  }, [collapse, episodesOpen]);

  const cues = useMemo(() => subtitleCues(story, duration, remote?.subtitles), [duration, remote, story]);
  const episodes = useMemo(
    () => Array.from({ length: story.episodeCount }, (_, index) => index + 1),
    [story.episodeCount],
  );

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const narrator = remote?.voice ?? STORY_VOICES[story.id]?.narrator;
  const subtitle = phase === 'ended' ? null : subtitleAt(cues, currentTime);
  const centerGlyph = phase === 'ended' ? '↻' : playing ? null : '▶';

  return (
    <View style={styles.overlay}>
      <StoryBanner story={story} style={StyleSheet.absoluteFill} />
      <View style={styles.scrimTop} pointerEvents="none" />
      <View style={styles.scrimBottom} pointerEvents="none" />

      <Pressable
        onPress={togglePlay}
        style={styles.center}
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause' : phase === 'ended' ? 'Replay' : 'Play'}
      >
        {centerGlyph ? (
          <View style={styles.centerBadge}>
            <Text style={styles.centerGlyph}>{centerGlyph}</Text>
          </View>
        ) : null}
      </Pressable>

      <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]} pointerEvents="box-none">
        <Pressable
          onPress={collapse}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Text style={styles.iconGlyph}>‹</Text>
        </Pressable>
        <Pressable
          onPress={() => setEpisodesOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel="Select episode"
          accessibilityState={{ expanded: episodesOpen }}
          style={({ pressed }) => [styles.episodeChip, pressed && styles.pressed]}
        >
          <Text style={styles.episodeChipLabel} numberOfLines={1}>
            Episode {CURRENT_EPISODE} / {story.episodeCount} {episodesOpen ? '▴' : '▾'}
          </Text>
        </Pressable>
        <Pressable
          onPress={close}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Close player"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Text style={styles.closeGlyph}>✕</Text>
        </Pressable>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.lg }]} pointerEvents="box-none">
        {subtitle ? (
          <View style={styles.subtitleBox} accessibilityLiveRegion="polite">
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>
        ) : null}
        <View pointerEvents="none">
          <Text style={styles.title} numberOfLines={1}>
            {story.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {phase === 'ended' ? `Episode ${CURRENT_EPISODE} finished` : `Episode ${CURRENT_EPISODE}`} · {story.genre}
            {narrator ? ` · Narrated by ${narrator}` : ''}
          </Text>
        </View>
        <View style={styles.track} pointerEvents="none">
          <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
        <View style={styles.timeRow} pointerEvents="none">
          <Text style={styles.time}>{formatTime(currentTime)}</Text>
          <Text style={styles.time}>{formatTime(duration)}</Text>
        </View>
      </View>

      {episodesOpen ? (
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setEpisodesOpen(false)} accessibilityLabel="Dismiss episodes" />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
            <Text style={styles.sheetTitle}>Episodes</Text>
            <Text style={styles.sheetNote}>
              Episode {CURRENT_EPISODE} is available now. More episodes are on the way.
            </Text>
            <FlatList
              data={episodes}
              keyExtractor={(item) => String(item)}
              numColumns={5}
              columnWrapperStyle={styles.gridRow}
              contentContainerStyle={styles.grid}
              initialNumToRender={30}
              renderItem={({ item }) => {
                const available = item <= PLAYABLE_EPISODES;
                const current = item === CURRENT_EPISODE;
                return (
                  <Pressable
                    disabled={!available}
                    onPress={() => {
                      setEpisodesOpen(false);
                      if (phase === 'ended' || !playing) {
                        togglePlay();
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={available ? `Play episode ${item}` : `Episode ${item}, coming soon`}
                    accessibilityState={{ disabled: !available, selected: current }}
                    style={({ pressed }) => [
                      styles.episodeCell,
                      current && styles.episodeCellCurrent,
                      !available && styles.episodeCellLocked,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.episodeNumber, current && styles.episodeNumberCurrent]}>{item}</Text>
                    {!available ? <Text style={styles.episodeSoon}>Soon</Text> : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
    zIndex: 30,
  },
  scrimTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 160,
    backgroundColor: 'rgba(11, 11, 15, 0.45)',
  },
  scrimBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '45%',
    backgroundColor: 'rgba(11, 11, 15, 0.6)',
  },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBadge: {
    width: 84,
    height: 84,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(11, 11, 15, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerGlyph: {
    color: colors.text,
    fontSize: 36,
    fontWeight: '800',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(11, 11, 15, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGlyph: {
    color: colors.text,
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '600',
    marginTop: -3,
  },
  closeGlyph: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  episodeChip: {
    flexShrink: 1,
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(11, 11, 15, 0.5)',
    borderWidth: 1,
    borderColor: 'rgba(244, 241, 234, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  episodeChipLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  subtitleBox: {
    alignSelf: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.lg,
    maxWidth: '100%',
  },
  subtitle: {
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 25,
    fontWeight: '700',
    textAlign: 'center',
  },
  title: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '800',
  },
  meta: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  track: {
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(244, 241, 234, 0.2)',
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  fill: {
    height: 4,
    backgroundColor: colors.accent,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  time: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '60%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    gap: spacing.xs,
  },
  sheetTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  sheetNote: {
    color: colors.textMuted,
    fontSize: 13,
    marginBottom: spacing.sm,
  },
  grid: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  gridRow: {
    gap: spacing.sm,
  },
  episodeCell: {
    flex: 1,
    maxWidth: '18%',
    aspectRatio: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  episodeCellCurrent: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  episodeCellLocked: {
    opacity: 0.45,
  },
  episodeNumber: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  episodeNumberCurrent: {
    color: colors.accent,
  },
  episodeSoon: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '700',
    marginTop: 1,
  },
  pressed: {
    opacity: 0.8,
  },
});
