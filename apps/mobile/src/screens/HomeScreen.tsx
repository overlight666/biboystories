import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { VideoComingSoonBanner } from '@/components/VideoComingSoonBanner';
import { VideoVersionBadge } from '@/components/VideoVersionBadge';
import { STORIES } from '@/data/stories';
import { colors, radii, spacing } from '@/theme';

export function HomeScreen() {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.kicker}>biboystories</Text>
        <Text style={styles.headline}>Voiced stories, ready now</Text>
        <Text style={styles.lede}>
          Browse current audio and text seasons. Video versions are labeled separately.
        </Text>

        <VideoComingSoonBanner />

        <View style={styles.list}>
          {STORIES.map((story) => (
            <Link key={story.id} href={`/story/${story.id}`} asChild>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open ${story.title}, audio and text story`}
                style={({ pressed }) => [styles.card, pressed && styles.pressed]}
              >
                <Text style={styles.format}>Audio / text · {story.episodeCount} episodes</Text>
                <Text style={styles.title}>{story.title}</Text>
                <Text style={styles.genre}>{story.genre}</Text>
                <Text style={styles.synopsis}>{story.synopsis}</Text>
                {story.featuredForVideo ? <VideoVersionBadge storyId={story.id} genre={story.genre} /> : null}
              </Pressable>
            </Link>
          ))}
        </View>
      </ScrollView>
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
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  kicker: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'none',
  },
  headline: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '800',
  },
  lede: {
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 22,
  },
  list: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  format: {
    color: colors.success,
    fontSize: 12,
    fontWeight: '700',
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
  },
  genre: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  synopsis: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.9,
  },
});
