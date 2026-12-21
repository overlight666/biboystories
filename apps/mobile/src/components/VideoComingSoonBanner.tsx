import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ButtonLabel } from '@/components/ButtonLabel';
import { EmailWaitlistForm } from '@/components/EmailWaitlistForm';
import { useWaitlist } from '@/context/WaitlistContext';
import {
  dismissBanner,
  isBannerDismissed,
  trackEvent,
} from '@/services/videoWaitlistService';
import { colors, radii, spacing } from '@/theme';

export function VideoComingSoonBanner() {
  const { status, snapshot, showEmailFallback, notifyWithPush, notifyWithEmail } = useWaitlist();
  const [visible, setVisible] = useState(false);
  const [notifying, setNotifying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (status === 'live') {
        if (!cancelled) {
          setVisible(false);
        }
        return;
      }
      const dismissed = await isBannerDismissed();
      if (!cancelled) {
        setVisible(!dismissed);
        if (!dismissed) {
          trackEvent('video_teaser_viewed', { source: 'home_banner' });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status]);

  if (!visible) {
    return null;
  }

  const subscribed = snapshot?.subscribed === true;

  return (
    <View style={styles.banner} accessibilityRole="summary">
      <View style={styles.headerRow}>
        <View style={styles.copy}>
          <Text style={styles.kicker}>Coming soon</Text>
          <Text style={styles.headline}>Video Stories are coming soon</Text>
          <Text style={styles.subtext}>
            Watch full vertical dramas—be the first to know when Episode 1 drops.
          </Text>
        </View>
        <Pressable
          onPress={() => {
            void (async () => {
              await dismissBanner();
              setVisible(false);
            })();
          }}
          accessibilityRole="button"
          accessibilityLabel="Dismiss Video Stories banner for 14 days"
          hitSlop={8}
          style={styles.dismiss}
        >
          <Text style={styles.dismissLabel}>X</Text>
        </Pressable>
      </View>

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
                await notifyWithPush('home_banner');
              } finally {
                setNotifying(false);
              }
            })();
          }}
          disabled={notifying}
          accessibilityRole="button"
          accessibilityLabel="Notify Me about Video Stories"
          accessibilityState={{ busy: notifying, disabled: notifying }}
          style={({ pressed }) => [styles.cta, pressed && styles.pressed, notifying && styles.pressed]}
        >
          {notifying ? (
            <ActivityIndicator color={colors.background} />
          ) : (
            <ButtonLabel style={styles.ctaLabel}>Notify Me</ButtonLabel>
          )}
        </Pressable>
      )}

      {!subscribed && showEmailFallback ? (
        <EmailWaitlistForm
          onSubmit={async (email) => {
            const result = await notifyWithEmail(email, 'home_banner');
            return result.status === 'subscribed';
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  copy: {
    flex: 1,
    gap: spacing.xs,
  },
  kicker: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  headline: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  subtext: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  dismiss: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
  },
  dismissLabel: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '700',
  },
  cta: {
    minHeight: 44,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  ctaLabel: {
    color: colors.background,
    fontWeight: '700',
    fontSize: 15,
    lineHeight: 20,
  },
  confirmed: {
    color: colors.success,
    fontWeight: '700',
    fontSize: 15,
  },
  pressed: {
    opacity: 0.86,
  },
});
