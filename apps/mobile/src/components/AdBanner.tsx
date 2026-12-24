import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { appLovinBannerConfig } from '@/ads/adsConfig';
import { getAppLovinMax } from '@/ads/appLovinMax';
import { useAds } from '@/context/AdsContext';
import { colors, radii, spacing } from '@/theme';

type AdBannerProps = {
  /** Horizontal space taken by the parent's padding, so the adaptive banner fits inside it. */
  horizontalInset?: number;
};

const DEFAULT_BANNER_HEIGHT = 50;

/**
 * AppLovin MAX adaptive banner. Shows a temporary in-house banner while MAX starts, when no
 * valid SDK key / banner unit is configured, the SDK isn't available (Expo Go, web), or the
 * ad fails to load.
 */
export function AdBanner({ horizontalInset = spacing.lg * 2 }: AdBannerProps) {
  const { bannerReady } = useAds();
  const { width } = useWindowDimensions();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [height, setHeight] = useState(DEFAULT_BANNER_HEIGHT);
  const config = appLovinBannerConfig();
  const max = getAppLovinMax();
  const bannerWidth = Math.floor(width - horizontalInset - 2);

  useEffect(() => {
    if (!max || !bannerReady) {
      return;
    }
    let cancelled = false;
    max.BannerAd.getAdaptiveHeightForWidth(bannerWidth)
      .then((adaptive) => {
        if (!cancelled && adaptive > 0) {
          setHeight(adaptive);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [max, bannerReady, bannerWidth]);

  if (!config || !max || !bannerReady || failed) {
    return <TemporaryAdBanner />;
  }

  const { AdView, AdFormat } = max;

  return (
    <View
      style={[styles.wrap, !loaded && styles.loading]}
      accessibilityLabel="Advertisement"
      accessibilityElementsHidden={!loaded}
    >
      {loaded ? <Text style={styles.label}>Advertisement</Text> : null}
      <AdView
        adUnitId={config.bannerUnitId}
        adFormat={AdFormat.BANNER}
        adaptiveBannerEnabled
        style={{ width: bannerWidth, height }}
        onAdLoaded={() => setLoaded(true)}
        onAdLoadFailed={(error) => {
          console.warn('[biboystories:ads] AppLovin banner failed to load', error.code, error.message);
          setFailed(true);
        }}
      />
    </View>
  );
}

const PROMO_ROTATE_MS = 12_000;

type Promo = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  cta: string;
  action: 'video' | 'share';
};

const PROMOS: Promo[] = [
  {
    icon: 'film',
    title: 'Video stories are coming',
    body: 'Join the waitlist and be the first to watch your favorite stories.',
    cta: 'Join',
    action: 'video',
  },
  {
    icon: 'share-social',
    title: 'Share Biboy Stories',
    body: 'New episodes every day, free to listen. Invite a friend.',
    cta: 'Share',
    action: 'share',
  },
];

/** Placeholder banner, sized like a real one, until a valid AdMob banner unit is configured. */
function TemporaryAdBanner() {
  const router = useRouter();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setIndex((current) => (current + 1) % PROMOS.length), PROMO_ROTATE_MS);
    return () => clearInterval(timer);
  }, []);

  const promo = PROMOS[index]!;
  const onPress = () => {
    if (promo.action === 'video') {
      router.push('/video');
    } else {
      void Share.share({ message: 'Listen to free voiced stories on Biboy Stories.' }).catch(() => undefined);
    }
  };

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Advertisement: ${promo.title}. ${promo.body}`}
      style={({ pressed }) => [styles.temp, pressed && styles.pressed]}
    >
      <Text style={styles.tempBadge}>AD</Text>
      <View style={styles.tempIcon}>
        <Ionicons name={promo.icon} size={22} color={colors.accent} />
      </View>
      <View style={styles.tempCopy}>
        <Text style={styles.tempTitle} numberOfLines={1}>
          {promo.title}
        </Text>
        <Text style={styles.tempBody} numberOfLines={2}>
          {promo.body}
        </Text>
      </View>
      <Text style={styles.tempCta}>{promo.cta}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  loading: {
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  label: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  temp: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tempBadge: {
    position: 'absolute',
    top: 4,
    right: 6,
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  tempIcon: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tempCopy: {
    flex: 1,
    gap: 2,
  },
  tempTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  tempBody: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
  },
  tempCta: {
    color: colors.background,
    backgroundColor: colors.accent,
    fontSize: 13,
    fontWeight: '800',
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  pressed: {
    opacity: 0.85,
  },
});
