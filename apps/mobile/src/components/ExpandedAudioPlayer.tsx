import { useEffect, useMemo, useState } from 'react';
import { BackHandler, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StoryBanner } from '@/components/StoryBanner';
import { useAudioPlayerSession } from '@/context/AudioPlayerContext';
import { useEpisodes, useStoryEpisodes } from '@/context/EpisodesContext';
import { usePlaybackHistory } from '@/context/PlaybackHistoryContext';
import { subtitleAt, subtitleCues } from '@/data/narration';
import type { Story } from '@/data/stories';
import { STORY_VOICES } from '@/data/storyVoices';
import { episodesAvailable, type StoryEpisodes } from '@/services/episodeService';
import { colors, radii, spacing } from '@/theme';

/** Matches the API's cap on how far past the newest episode listeners can queue. */
const MAX_EPISODES_AHEAD = 3;

type EpisodeState = 'ready' | 'writing' | 'prepare' | 'locked';

function episodeState(episode: number, data: StoryEpisodes): EpisodeState {
  if (episode === 1 || data.episodes[episode]) {
    return 'ready';
  }
  if (episode <= data.wantedThrough) {
    return 'writing';
  }
  if (episodesAvailable() && episode <= data.newestReady + MAX_EPISODES_AHEAD) {
    return 'prepare';
  }
  return 'locked';
}

const STATE_LABEL: Record<EpisodeState, string | null> = {
  ready: null,
  writing: 'Writing',
  prepare: 'Prepare',
  locked: 'Soon',
};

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
  const {
    narration: remote,
    ad,
    episode,
    episodeTitle,
    playing,
    phase,
    currentTime,
    duration,
    playEpisode,
    togglePlay,
    collapse,
    close,
  } = useAudioPlayerSession();
  const episodeData = useStoryEpisodes(story.id);
  const { request } = useEpisodes();
  const completedEpisodes = usePlaybackHistory().completed[story.id];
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

  const cues = useMemo(
    () => (ad ? ad.subtitles : subtitleCues(story, duration, remote?.subtitles)),
    [ad, duration, remote, story],
  );
  const episodes = useMemo(
    () => Array.from({ length: story.episodeCount }, (_, index) => index + 1),
    [story.episodeCount],
  );

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const narrator = remote?.voice ?? STORY_VOICES[story.id]?.narrator;
  const subtitle = phase === 'ended' ? null : subtitleAt(cues, currentTime);
  const centerGlyph = phase === 'ended' ? '↻' : playing ? null : '▶';
  const nextEpisode = episode + 1;
  const nextState = nextEpisode <= story.episodeCount ? episodeState(nextEpisode, episodeData) : null;

  const selectEpisode = (item: number, state: EpisodeState) => {
    if (state === 'ready') {
      setEpisodesOpen(false);
      if (item === episode) {
        if (phase === 'ended' || !playing) {
          togglePlay();
        }
      } else {
        playEpisode(story.id, item);
      }
    } else if (state === 'prepare') {
      void request(story.id, item);
    }
  };

  const readyCount = Object.keys(episodeData.episodes).length + 1;
  const completedCount = completedEpisodes?.length ?? 0;
  const sheetNote = !episodesAvailable()
    ? 'Episode 1 is available now. More episodes are on the way.'
    : episodeData.generating
      ? `${readyCount} ready, ${completedCount} finished. New episodes are being written; they appear here in a minute or two.`
      : `${readyCount} ready, ${completedCount} finished. Tap "Prepare" to have the next episodes written for you.`;

  return (
    <View style={styles.overlay}>
      <StoryBanner story={story} showTitle={false} style={StyleSheet.absoluteFill} />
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
            Episode {episode} / {story.episodeCount} {episodesOpen ? '▴' : '▾'}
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
        {phase === 'ended' && nextState && nextState !== 'locked' ? (
          <Pressable
            disabled={nextState === 'writing'}
            onPress={() => selectEpisode(nextEpisode, nextState)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.nextButton,
              nextState === 'writing' && styles.nextButtonWaiting,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.nextButtonLabel}>
              {nextState === 'ready'
                ? `▶ Play Episode ${nextEpisode}`
                : nextState === 'writing'
                  ? `Writing Episode ${nextEpisode}…`
                  : `Prepare Episode ${nextEpisode}`}
            </Text>
          </Pressable>
        ) : null}
        <View pointerEvents="none">
          <Text style={styles.title} numberOfLines={1}>
            {story.title}
          </Text>
          {phase === 'ad' ? (
            <View style={styles.adRow}>
              <Text style={styles.adBadge}>AD</Text>
              <Text style={styles.meta} numberOfLines={1}>
                Episode {episode} starts in {Math.max(0, Math.ceil(duration - currentTime))}s
              </Text>
            </View>
          ) : (
            <Text style={styles.meta} numberOfLines={1}>
              {phase === 'ended' ? `Episode ${episode} finished` : `Episode ${episode}`}
              {episodeTitle ? ` · ${episodeTitle}` : ''} · {story.genre}
              {narrator ? ` · Narrated by ${narrator}` : ''}
            </Text>
          )}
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
            <Text style={styles.sheetNote}>{sheetNote}</Text>
            <FlatList
              data={episodes}
              extraData={[episodeData, completedEpisodes, episode]}
              keyExtractor={(item) => String(item)}
              numColumns={5}
              columnWrapperStyle={styles.gridRow}
              contentContainerStyle={styles.grid}
              initialNumToRender={30}
              renderItem={({ item }) => {
                const state = episodeState(item, episodeData);
                const current = item === episode;
                const done = state === 'ready' && (completedEpisodes?.includes(item) ?? false);
                const label = done && !current ? 'Done' : STATE_LABEL[state];
                return (
                  <Pressable
                    disabled={state === 'locked' || state === 'writing'}
                    onPress={() => selectEpisode(item, state)}
                    accessibilityRole="button"
                    accessibilityLabel={
                      state === 'ready'
                        ? `Play episode ${item}${done ? ', finished' : ''}`
                        : state === 'writing'
                          ? `Episode ${item}, being written`
                          : state === 'prepare'
                            ? `Prepare episode ${item}`
                            : `Episode ${item}, coming soon`
                    }
                    accessibilityState={{ disabled: state === 'locked' || state === 'writing', selected: current }}
                    style={({ pressed }) => [
                      styles.episodeCell,
                      done && styles.episodeCellDone,
                      current && styles.episodeCellCurrent,
                      state === 'prepare' && styles.episodeCellPrepare,
                      (state === 'locked' || state === 'writing') && styles.episodeCellLocked,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.episodeNumber,
                        done && styles.episodeNumberDone,
                        current && styles.episodeNumberCurrent,
                      ]}
                    >
                      {item}
                    </Text>
                    {label ? (
                      <Text
                        style={[
                          styles.episodeSoon,
                          state === 'prepare' && styles.episodePrepare,
                          done && styles.episodeDoneLabel,
                        ]}
                      >
                        {done && !current ? '✓ Done' : label}
                      </Text>
                    ) : null}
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
  episodeCellPrepare: {
    borderStyle: 'dashed',
    borderColor: colors.accent,
  },
  episodePrepare: {
    color: colors.accent,
  },
  episodeCellDone: {
    backgroundColor: 'rgba(125, 206, 160, 0.14)',
    borderColor: 'rgba(125, 206, 160, 0.55)',
  },
  episodeNumberDone: {
    color: colors.success,
  },
  episodeDoneLabel: {
    color: colors.success,
  },
  adRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 2,
  },
  adBadge: {
    color: colors.background,
    backgroundColor: colors.accent,
    fontSize: 11,
    fontWeight: '900',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
  nextButton: {
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    marginBottom: spacing.md,
  },
  nextButtonWaiting: {
    backgroundColor: 'rgba(11, 11, 15, 0.6)',
    borderWidth: 1,
    borderColor: 'rgba(244, 241, 234, 0.25)',
  },
  nextButtonLabel: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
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
