import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdBanner } from '@/components/AdBanner';
import { ButtonLabel } from '@/components/ButtonLabel';
import { StoryBanner } from '@/components/StoryBanner';
import { VideoVersionBadge } from '@/components/VideoVersionBadge';
import { useAudioPlayerSession } from '@/context/AudioPlayerContext';
import { useRemoteNarrations } from '@/context/NarrationsContext';
import { useStories } from '@/context/StoriesContext';
import { STORY_VOICES } from '@/data/storyVoices';
import { useMiniPlayerInset } from '@/hooks/useMiniPlayerInset';
import { usePlayStoryWithAds } from '@/hooks/usePlayStoryWithAds';
import { colors, radii, spacing } from '@/theme';

type StoryDetailScreenProps = {
  storyId: string;
};

export function StoryDetailScreen({ storyId }: StoryDetailScreenProps) {
  const story = useStories().find((item) => item.id === storyId);
  const { story: activeStory, episode, phase, playing } = useAudioPlayerSession();
  const playStory = usePlayStoryWithAds();
  const miniInset = useMiniPlayerInset();
  const remoteNarration = useRemoteNarrations()[storyId];
  const narrator = remoteNarration?.voice ?? STORY_VOICES[storyId]?.narrator;

  if (!story) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.missing}>This story is not in the local catalog.</Text>
      </SafeAreaView>
    );
  }

  const isActive = activeStory?.id === story.id;

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: spacing.xxl + miniInset }]}>
        <AdBanner />
        <View style={styles.posterWrap}>
          <StoryBanner story={story} showTitle={false} style={styles.poster} />
        </View>
        <View style={styles.card}>
          <Text style={styles.format}>Audio story · {story.language}</Text>
          <Text style={styles.title}>{story.title}</Text>
          <Text style={styles.meta}>
            {story.genre} · {story.episodeCount} episodes
          </Text>
          <Text style={styles.language}>
            Language: {story.language}
            {narrator ? ` · Narrated by ${narrator}` : ''}
          </Text>
          <Text style={styles.synopsis}>{story.synopsis}</Text>
          <Text style={styles.note}>
            {isActive && phase === 'ended'
              ? `Episode ${episode} has finished. Open the player to pick the next episode.`
              : isActive && playing
                ? `Episode ${episode} is playing. The next one starts automatically when it's ready.`
                : isActive
                  ? 'Playback is paused. The mini player stays available while you browse.'
                  : 'Tap Listen to play Episode 1. Later episodes are written for you as you listen.'}
          </Text>
          <Pressable
            onPress={() => {
              playStory(story.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Listen to ${story.title}`}
            style={({ pressed }) => [styles.listen, pressed && styles.pressed]}
          >
            <ButtonLabel style={styles.listenLabel}>{isActive ? 'Restart episode 1' : 'Listen to episode 1'}</ButtonLabel>
          </Pressable>
          <VideoVersionBadge storyId={story.id} genre={story.genre} />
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
    gap: spacing.lg,
  },
  posterWrap: {
    alignSelf: 'center',
    borderRadius: radii.lg,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  poster: {
    width: 220,
    aspectRatio: 2 / 3,
    borderRadius: radii.lg,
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
  language: {
    color: colors.text,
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
  listen: {
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listenLabel: {
    color: colors.background,
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 22,
  },
  missing: {
    color: colors.text,
    fontSize: 16,
    padding: spacing.lg,
  },
  pressed: {
    opacity: 0.86,
  },
});
