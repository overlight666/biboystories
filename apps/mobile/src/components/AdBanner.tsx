import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { bannerUnitId, getGoogleMobileAds } from '@/ads/googleMobileAds';
import { useAds } from '@/context/AdsContext';
import { colors, radii, spacing } from '@/theme';

type AdBannerProps = {
  /** Horizontal space taken by the parent's padding, so the adaptive banner fits inside it. */
  horizontalInset?: number;
};

export function AdBanner({ horizontalInset = spacing.lg * 2 }: AdBannerProps) {
  const { ready } = useAds();
  const { width } = useWindowDimensions();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const ads = getGoogleMobileAds();

  if (!ready || !ads || failed) {
    return null;
  }

  const { BannerAd, BannerAdSize } = ads;

  return (
    <View
      style={[styles.wrap, !loaded && styles.collapsed]}
      accessibilityLabel="Advertisement"
      accessibilityElementsHidden={!loaded}
    >
      {loaded ? <Text style={styles.label}>Advertisement</Text> : null}
      <BannerAd
        unitId={bannerUnitId(ads)}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        width={Math.floor(width - horizontalInset - 2)}
        onAdLoaded={() => setLoaded(true)}
        onAdFailedToLoad={(error) => {
          console.warn('[biboystories:ads] banner failed to load', error.message);
          setFailed(true);
        }}
      />
    </View>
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
  collapsed: {
    paddingVertical: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  label: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
});
