import { Link } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ButtonLabel } from '@/components/ButtonLabel';
import { VideoComingSoonBanner } from '@/components/VideoComingSoonBanner';
import { VideoVersionBadge } from '@/components/VideoVersionBadge';
import { useAudioPlayerSession } from '@/context/AudioPlayerContext';
import { STORIES, type Story } from '@/data/stories';
import { useMiniPlayerInset } from '@/hooks/useMiniPlayerInset';
import { colors, radii, spacing } from '@/theme';

function StoryCard({ story }: { story: Story }) {
  const { playStory } = useAudioPlayerSession();

  return (
    <View style={styles.card}>
      <Link href={`/story/${story.id}`} asChild>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${story.title}, ${story.language} audio story`}
          style={({ pressed }) => [styles.cardBody, pressed && styles.pressed]}
        >
          <Text style={styles.format}>
            Audio · {story.language} · {story.episodeCount} episodes
          </Text>
          <Text style={styles.title}>{story.title}</Text>
          <Text style={styles.genre}>{story.genre}</Text>
          <Text style={styles.language}>Language: {story.language}</Text>
          <Text style={styles.synopsis}>{story.synopsis}</Text>
          {story.featuredForVideo ? <VideoVersionBadge storyId={story.id} genre={story.genre} /> : null}
        </Pressable>
      </Link>
      <Pressable
        onPress={() => {
          playStory(story.id);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Listen to ${story.title}`}
        style={({ pressed }) => [styles.listen, pressed && styles.pressed]}
      >
        <ButtonLabel style={styles.listenLabel}>Listen</ButtonLabel>
      </Pressable>
    </View>
  );
}

export function HomeScreen() {
  const miniInset = useMiniPlayerInset();

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={STORIES}
        keyExtractor={(story) => story.id}
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xxl + miniInset }]}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.kicker}>biboystories</Text>
            <Text style={styles.headline}>Voiced stories, ready now</Text>
            <Text style={styles.lede}>
              Browse current audio seasons. A voice ad plays before and during listening. Video versions
              are labeled separately.
            </Text>
            <Text style={styles.count}>{STORIES.length} stories in the catalog</Text>
            <VideoComingSoonBanner />
          </View>
        }
        renderItem={({ item }) => <StoryCard story={item} />}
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
    paddingBottom: spacing.xxl,
  },
  header: {
    gap: spacing.lg,
    marginBottom: spacing.lg,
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
  count: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  separator: {
    height: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardBody: {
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
  language: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  synopsis: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  listen: {
    minHeight: 44,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listenLabel: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.9,
  },
});
