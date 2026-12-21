import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { VideoVersionBadge } from '@/components/VideoVersionBadge';
import { getStoryById } from '@/data/stories';
import { colors, radii, spacing } from '@/theme';

type StoryDetailScreenProps = {
  storyId: string;
};

export function StoryDetailScreen({ storyId }: StoryDetailScreenProps) {
  const story = getStoryById(storyId);

  if (!story) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.missing}>This story is not in the local catalog.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <View style={styles.card}>
        <Text style={styles.format}>Now playing as audio and text</Text>
        <Text style={styles.title}>{story.title}</Text>
        <Text style={styles.meta}>
          {story.genre} · {story.episodeCount} episodes
        </Text>
        <Text style={styles.synopsis}>{story.synopsis}</Text>
        <Text style={styles.note}>
          This screen is a placeholder for the current voiced season. There is no video player here.
        </Text>
        {story.featuredForVideo ? (
          <VideoVersionBadge storyId={story.id} genre={story.genre} />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  format: {
    color: colors.success,
    fontSize: 12,
    fontWeight: '700',
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '800',
  },
  meta: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '700',
  },
  synopsis: {
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 22,
  },
  note: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  missing: {
    color: colors.text,
    fontSize: 16,
  },
});
