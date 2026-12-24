import Ionicons from '@expo/vector-icons/Ionicons';
import { Link } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdBanner } from '@/components/AdBanner';
import { ButtonLabel } from '@/components/ButtonLabel';
import { HomeSections } from '@/components/HomeSections';
import { StoryBanner } from '@/components/StoryBanner';
import { VideoComingSoonBanner } from '@/components/VideoComingSoonBanner';
import { VideoVersionBadge } from '@/components/VideoVersionBadge';
import { useAudioPlayerSession } from '@/context/AudioPlayerContext';
import { LANGUAGE_LABELS, useLanguagePreferences } from '@/context/LanguagePreferencesContext';
import { useStories } from '@/context/StoriesContext';
import type { Story, StoryLanguage } from '@/data/stories';
import { useMiniPlayerInset } from '@/hooks/useMiniPlayerInset';
import { usePlayStoryWithAds } from '@/hooks/usePlayStoryWithAds';
import { colors, radii, spacing } from '@/theme';

const BANNER_EVERY_N_STORIES = 6;
const ALL = 'all';

type FilterOption = { value: string; label: string };

function FilterRow({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: FilterOption[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  return (
    <View style={styles.filterGroup}>
      <Text style={styles.filterLabel}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {options.map((option) => {
          const active = option.value === selected;
          return (
            <Pressable
              key={option.value}
              onPress={() => onSelect(option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${label}: ${option.label}`}
              style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
            >
              <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function StoryCard({ story }: { story: Story }) {
  const playStory = usePlayStoryWithAds();
  const { story: activeStory, playing } = useAudioPlayerSession();
  const nowPlaying = activeStory?.id === story.id && playing;

  return (
    <View style={styles.card}>
      <Link href={`/story/${story.id}`} asChild>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${story.title}, ${story.genre}, ${LANGUAGE_LABELS[story.language]}`}
          style={({ pressed }) => [styles.cardBody, pressed && styles.pressed]}
        >
          <StoryBanner story={story} compact style={styles.thumb} />
          <View style={styles.cardInfo}>
            <Text style={styles.title} numberOfLines={2}>
              {story.title}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {story.genre} · {LANGUAGE_LABELS[story.language]}
            </Text>
            <Text style={styles.episodes}>{story.episodeCount} episodes</Text>
            <Text style={styles.synopsis} numberOfLines={2}>
              {story.synopsis}
            </Text>
          </View>
        </Pressable>
      </Link>
      {story.featuredForVideo ? <VideoVersionBadge storyId={story.id} genre={story.genre} /> : null}
      <Pressable
        onPress={() => {
          playStory(story.id);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Listen to ${story.title}`}
        style={({ pressed }) => [styles.listen, pressed && styles.pressed]}
      >
        <Ionicons name={nowPlaying ? 'volume-high' : 'play'} size={16} color={colors.background} />
        <ButtonLabel style={styles.listenLabel}>{nowPlaying ? 'Playing' : 'Listen'}</ButtonLabel>
      </Pressable>
    </View>
  );
}

export function HomeScreen() {
  const miniInset = useMiniPlayerInset();
  const allStories = useStories();
  const { enabledLanguages } = useLanguagePreferences();
  const [languageChoice, setLanguageChoice] = useState<string>(ALL);
  const [genreChoice, setGenreChoice] = useState<string>(ALL);

  const language = enabledLanguages.includes(languageChoice as StoryLanguage) ? languageChoice : ALL;

  const languageStories = useMemo(
    () =>
      allStories.filter((story) =>
        language === ALL ? enabledLanguages.includes(story.language) : story.language === language,
      ),
    [allStories, enabledLanguages, language],
  );

  const genres = useMemo(
    () => [...new Set(languageStories.map((story) => story.genre))].sort((a, b) => a.localeCompare(b)),
    [languageStories],
  );
  const genre = genres.includes(genreChoice) ? genreChoice : ALL;

  const stories = useMemo(
    () => (genre === ALL ? languageStories : languageStories.filter((story) => story.genre === genre)),
    [genre, languageStories],
  );

  const languageOptions: FilterOption[] = [
    { value: ALL, label: 'All' },
    ...enabledLanguages.map((item) => ({ value: item, label: LANGUAGE_LABELS[item] })),
  ];
  const genreOptions: FilterOption[] = [{ value: ALL, label: 'All' }, ...genres.map((item) => ({ value: item, label: item }))];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={stories}
        keyExtractor={(story) => story.id}
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xxl + miniInset }]}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.titleBlock}>
              <Text style={styles.kicker}>BIBOY STORIES</Text>
              <Text style={styles.headline}>Voiced stories, ready now</Text>
            </View>
            <VideoComingSoonBanner />
            <View style={styles.filters}>
              <FilterRow label="Language" options={languageOptions} selected={language} onSelect={setLanguageChoice} />
              <FilterRow label="Genre" options={genreOptions} selected={genre} onSelect={setGenreChoice} />
            </View>
            {genre === ALL ? <HomeSections stories={languageStories} /> : null}
            <View style={styles.allHeader}>
              <Text style={styles.allTitle}>{genre === ALL ? 'All stories' : genre}</Text>
              <Text style={styles.count}>
                {stories.length} {stories.length === 1 ? 'story' : 'stories'}
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No stories match these filters</Text>
            <Text style={styles.emptyCopy}>Try another genre, or enable more languages in Settings.</Text>
          </View>
        }
        renderItem={({ item, index }) =>
          (index + 1) % BANNER_EVERY_N_STORIES === 0 ? (
            <View style={styles.cardWithAd}>
              <StoryCard story={item} />
              <AdBanner />
            </View>
          ) : (
            <StoryCard story={item} />
          )
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
  },
  header: {
    gap: spacing.lg,
    marginBottom: spacing.md,
  },
  titleBlock: {
    gap: spacing.xs,
  },
  kicker: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  headline: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
  },
  filters: {
    gap: spacing.md,
  },
  filterGroup: {
    gap: spacing.sm,
  },
  filterLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  chips: {
    gap: spacing.sm,
    paddingRight: spacing.lg,
  },
  chip: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  chipActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  chipLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  chipLabelActive: {
    color: colors.accent,
  },
  allHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  allTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
  },
  count: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  separator: {
    height: spacing.md,
  },
  cardWithAd: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
  },
  cardBody: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  thumb: {
    width: 72,
    height: 108,
    borderRadius: radii.md,
  },
  cardInfo: {
    flex: 1,
    gap: 3,
  },
  title: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  meta: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  episodes: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  synopsis: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  listen: {
    minHeight: 44,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listenLabel: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 20,
  },
  empty: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xxl,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  emptyCopy: {
    color: colors.textMuted,
    fontSize: 14,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.9,
  },
});
