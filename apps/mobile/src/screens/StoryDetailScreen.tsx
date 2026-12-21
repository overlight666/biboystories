import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ButtonLabel } from '@/components/ButtonLabel';
import { VideoVersionBadge } from '@/components/VideoVersionBadge';
import { useActiveVoiceAd, useAudioPlayerSession } from '@/context/AudioPlayerContext';
import { getStoryById } from '@/data/stories';
import { useMiniPlayerInset } from '@/hooks/useMiniPlayerInset';
import { colors, radii, spacing } from '@/theme';

type StoryDetailScreenProps = {
  storyId: string;
};

export function StoryDetailScreen({ storyId }: StoryDetailScreenProps) {
  const story = getStoryById(storyId);
  const { playStory, story: activeStory, phase, playing } = useAudioPlayerSession();
  const ad = useActiveVoiceAd();
  const miniInset = useMiniPlayerInset();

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
        <View style={styles.card}>
          <Text style={styles.format}>Audio story · {story.language}</Text>
          <Text style={styles.title}>{story.title}</Text>
          <Text style={styles.meta}>
            {story.genre} · {story.episodeCount} episodes
          </Text>
          <Text style={styles.language}>Language: {story.language}</Text>
          <Text style={styles.synopsis}>{story.synopsis}</Text>
          {isActive && ad ? (
            <View style={styles.adBanner} accessibilityLabel="Advertisement. Voice ad playing.">
              <Text style={styles.adBadge}>AD</Text>
              <Text style={styles.adHeading}>{ad.heading}</Text>
              <Text style={styles.adCopy}>{ad.transcript}</Text>
            </View>
          ) : null}
          <Text style={styles.note}>
            {isActive && ad
              ? 'A labeled voice advertisement is playing. The episode continues after this break.'
              : isActive && phase === 'ended'
                ? 'This episode has finished. Replay starts with another voice ad.'
                : isActive && playing
                  ? 'The voiced episode is playing. A labeled voice ad is inserted mid-story.'
                  : isActive
                    ? 'Playback is paused. The mini player stays available while you browse.'
                    : 'Tap Listen to play the voiced episode. A spoken advertisement plays first and again as a mid-story break. There is no video player here.'}
          </Text>
          <Pressable
            onPress={() => {
              playStory(story.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Listen to ${story.title}`}
            style={({ pressed }) => [styles.listen, pressed && styles.pressed]}
          >
            <ButtonLabel style={styles.listenLabel}>{isActive ? 'Restart with ad' : 'Listen'}</ButtonLabel>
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
    fontSize: 16,
    fontWeight: '800',
  },
  adCopy: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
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
