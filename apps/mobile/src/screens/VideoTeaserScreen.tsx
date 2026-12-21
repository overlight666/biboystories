import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ButtonLabel } from '@/components/ButtonLabel';
import { EmailWaitlistForm } from '@/components/EmailWaitlistForm';
import { GenrePoll } from '@/components/GenrePoll';
import { StoryPreviewCard } from '@/components/StoryPreviewCard';
import { useWaitlist } from '@/context/WaitlistContext';
import { useMiniPlayerInset } from '@/hooks/useMiniPlayerInset';
import { trackEvent } from '@/services/videoWaitlistService';
import { colors, radii, spacing } from '@/theme';

const HIGHLIGHTS = [
  '9:16 vertical dramas',
  'Full AI voice acting',
  'Subtitles included',
] as const;

export function VideoTeaserScreen() {
  const {
    status,
    snapshot,
    showEmailFallback,
    notifyWithPush,
    notifyWithEmail,
    voteGenres,
  } = useWaitlist();
  const [draftGenres, setDraftGenres] = useState<string[] | null>(null);
  const [notifying, setNotifying] = useState(false);
  const selectedGenres = draftGenres ?? snapshot?.preferredGenres ?? [];
  const miniInset = useMiniPlayerInset();

  useEffect(() => {
    trackEvent('video_teaser_viewed', { source: 'video_tab' });
  }, []);

  const subscribed = snapshot?.subscribed === true;
  const headline =
    status === 'live'
      ? 'Video Stories are live'
      : status === 'beta'
        ? 'Video Stories are in beta'
        : 'Video Stories are coming soon';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: spacing.xxl + miniInset }]}>
        <Text style={styles.kicker}>Watch</Text>
        <Text style={styles.headline}>{headline}</Text>
        <Text style={styles.lede}>
          Audio and text seasons are available today. Full vertical video is next.
        </Text>

        <StoryPreviewCard />

        <View style={styles.bullets} accessibilityRole="text">
          {HIGHLIGHTS.map((item, index) => (
            <Text key={item} style={styles.bullet}>
              {item}
              {index < HIGHLIGHTS.length - 1 ? '  •  ' : ''}
            </Text>
          ))}
        </View>

        <GenrePoll
          selected={selectedGenres}
          onChange={(genres) => {
            setDraftGenres(genres);
            void voteGenres(genres);
          }}
        />

        {subscribed ? (
          <Text style={styles.confirmed} accessibilityLiveRegion="polite">
            {"✓ You're on the list"}
          </Text>
        ) : (
          <Pressable
            onPress={() => {
              void (async () => {
                setNotifying(true);
                try {
                  await notifyWithPush('video_tab');
                } finally {
                  setNotifying(false);
                }
              })();
            }}
            disabled={notifying}
            accessibilityRole="button"
            accessibilityLabel="Notify Me When It Launches"
            accessibilityState={{ busy: notifying, disabled: notifying }}
            style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
          >
            {notifying ? (
              <ActivityIndicator color={colors.background} />
            ) : (
              <ButtonLabel style={styles.ctaLabel}>Notify Me When It Launches</ButtonLabel>
            )}
          </Pressable>
        )}

        {!subscribed && showEmailFallback ? (
          <EmailWaitlistForm
            onSubmit={async (email) => {
              const result = await notifyWithEmail(email, 'video_tab');
              return result.status === 'subscribed';
            }}
          />
        ) : null}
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
    textTransform: 'uppercase',
  },
  headline: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '800',
    lineHeight: 34,
  },
  lede: {
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 22,
  },
  bullets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  bullet: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  cta: {
    minHeight: 52,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  ctaLabel: {
    color: colors.background,
    fontWeight: '800',
    fontSize: 16,
    lineHeight: 22,
  },
  confirmed: {
    color: colors.success,
    fontWeight: '800',
    fontSize: 16,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.86,
  },
});
