import Ionicons from '@expo/vector-icons/Ionicons';
import { Link } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { StoryBanner } from '@/components/StoryBanner';
import { useAudioPlayerSession } from '@/context/AudioPlayerContext';
import { LANGUAGE_LABELS } from '@/context/LanguagePreferencesContext';
import type { Story } from '@/data/stories';
import { usePlayStoryWithAds } from '@/hooks/usePlayStoryWithAds';
import { fetchHotStoryIds, loadCachedHotStoryIds } from '@/services/popularityService';
import { colors, radii, spacing } from '@/theme';

const FEATURED_COUNT = 6;
const HOT_COUNT = 10;
const NEW_COUNT = 10;
/** Stories added within this many days count as new. */
const NEW_WINDOW_DAYS = 45;

/** Day the app was opened; seeds the daily rotation of featured picks. */
const TODAY = new Date().toISOString().slice(0, 10);
const NEW_SINCE = new Date(Date.now() - NEW_WINDOW_DAYS * 24 * 60 * 60_000).toISOString().slice(0, 10);

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  }
  return value >>> 0;
}

/** Same order all day, a new order each day. */
function dailyShuffle(stories: Story[]): Story[] {
  return [...stories].sort((a, b) => hash(TODAY + a.id) - hash(TODAY + b.id));
}

function useHotStoryIds(): string[] {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    let fresh = false;
    const refresh = async () => {
      const remote = await fetchHotStoryIds();
      if (!cancelled && remote) {
        fresh = true;
        setIds(remote);
      }
    };
    void loadCachedHotStoryIds().then((cached) => {
      if (!cancelled && !fresh) {
        setIds(cached);
      }
    });
    void refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refresh();
      }
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);
  return ids;
}

function SectionHeader({ icon, title, subtitle }: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Ionicons name={icon} size={18} color={colors.accent} />
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.sectionSubtitle} numberOfLines={1}>
        {subtitle}
      </Text>
    </View>
  );
}

function FeaturedCard({ story }: { story: Story }) {
  const playStory = usePlayStoryWithAds();
  const { story: activeStory, playing } = useAudioPlayerSession();
  const nowPlaying = activeStory?.id === story.id && playing;
  return (
    <View style={styles.featuredCard}>
      <Link href={`/story/${story.id}`} asChild>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${story.title}, featured ${story.genre} story`}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <StoryBanner story={story} style={styles.featuredBanner} />
          <Text style={styles.featuredSynopsis} numberOfLines={2}>
            {story.synopsis}
          </Text>
        </Pressable>
      </Link>
      <View style={styles.featuredFooter}>
        <Text style={styles.cardMeta} numberOfLines={1}>
          {LANGUAGE_LABELS[story.language]} · {story.episodeCount} episodes
        </Text>
        <Pressable
          onPress={() => playStory(story.id)}
          accessibilityRole="button"
          accessibilityLabel={`Listen to ${story.title}`}
          style={({ pressed }) => [styles.listenPill, pressed && styles.pressed]}
        >
          <Ionicons name={nowPlaying ? 'volume-high' : 'play'} size={14} color={colors.background} />
          <Text style={styles.listenPillLabel}>{nowPlaying ? 'Playing' : 'Listen'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function PosterCard({ story, badge }: { story: Story; badge: { label: string; tone: 'hot' | 'new' } }) {
  return (
    <Link href={`/story/${story.id}`} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${story.title}, ${story.genre}, ${LANGUAGE_LABELS[story.language]}`}
        style={({ pressed }) => [styles.poster, pressed && styles.pressed]}
      >
        <View>
          <StoryBanner story={story} compact style={styles.posterArt} />
          <Text style={[styles.badge, badge.tone === 'hot' ? styles.badgeHot : styles.badgeNew]}>{badge.label}</Text>
        </View>
        <Text style={styles.posterTitle} numberOfLines={2}>
          {story.title}
        </Text>
        <Text style={styles.cardMeta} numberOfLines={1}>
          {story.genre}
        </Text>
      </Pressable>
    </Link>
  );
}

/** Featured, Hot and New rows for Home, drawn from the stories matching the language filter. */
export function HomeSections({ stories }: { stories: Story[] }) {
  const hotIds = useHotStoryIds();

  const featured = useMemo(
    () => dailyShuffle(stories.filter((story) => story.featuredForVideo)).slice(0, FEATURED_COUNT),
    [stories],
  );

  const hot = useMemo(() => {
    const byId = new Map(stories.map((story) => [story.id, story]));
    const ranked = hotIds.map((id) => byId.get(id)).filter((story): story is Story => story !== undefined);
    // Until enough listeners have played stories this week, fill the row with daily picks.
    const fill = dailyShuffle(stories.filter((story) => !ranked.includes(story) && !featured.includes(story)));
    return [...ranked, ...fill].slice(0, HOT_COUNT);
  }, [featured, hotIds, stories]);

  const fresh = useMemo(
    () =>
      stories
        .filter((story) => story.addedOn && story.addedOn >= NEW_SINCE)
        .sort((a, b) => (b.addedOn ?? '').localeCompare(a.addedOn ?? ''))
        .slice(0, NEW_COUNT),
    [stories],
  );

  return (
    <View style={styles.sections}>
      {featured.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader icon="star" title="Featured" subtitle="Hand-picked for today" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {featured.map((story) => (
              <FeaturedCard key={story.id} story={story} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {hot.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader icon="flame" title="Hot" subtitle="Most played this week" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {hot.map((story, index) => (
              <PosterCard key={story.id} story={story} badge={{ label: `#${index + 1}`, tone: 'hot' }} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {fresh.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader icon="sparkles" title="New" subtitle="Just added" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {fresh.map((story) => (
              <PosterCard key={story.id} story={story} badge={{ label: 'NEW', tone: 'new' }} />
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sections: {
    gap: spacing.xl,
  },
  section: {
    gap: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
  },
  sectionSubtitle: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  row: {
    gap: spacing.md,
    paddingRight: spacing.lg,
  },
  featuredCard: {
    width: 216,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  featuredBanner: {
    width: '100%',
    aspectRatio: 2 / 3,
    borderRadius: radii.md,
  },
  featuredSynopsis: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  featuredFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  cardMeta: {
    flexShrink: 1,
    color: colors.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  listenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.accent,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  listenPillLabel: {
    color: colors.background,
    fontSize: 13,
    fontWeight: '800',
  },
  poster: {
    width: 120,
    gap: 4,
  },
  posterArt: {
    width: 120,
    height: 180,
    borderRadius: radii.md,
  },
  posterTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
    marginTop: 2,
  },
  badge: {
    position: 'absolute',
    top: spacing.xs,
    left: spacing.xs,
    fontSize: 11,
    fontWeight: '900',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
  badgeHot: {
    color: '#FFFFFF',
    backgroundColor: colors.coral,
  },
  badgeNew: {
    color: colors.background,
    backgroundColor: colors.success,
  },
  pressed: {
    opacity: 0.85,
  },
});
