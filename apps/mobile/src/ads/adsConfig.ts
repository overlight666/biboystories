import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

/** Expo Go and web don't include the Google Mobile Ads native SDK. */
export const ADS_SUPPORTED =
  (Platform.OS === 'ios' || Platform.OS === 'android') &&
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

/** Show one interstitial every N story plays (0 disables interstitials). */
export const INTERSTITIAL_EVERY_N_PLAYS = parseCount(process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_EVERY, 3);
export const INTERSTITIAL_MIN_INTERVAL_MS = 4 * 60 * 1000;

type AdUnitIds = {
  interstitial: string | undefined;
};

function clean(value: string | undefined): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function parseCount(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/** AppLovin MAX SDK keys are 86 URL-safe characters; MAX ad unit IDs are 16 hex characters. */
const APPLOVIN_SDK_KEY = /^[A-Za-z0-9_-]{80,100}$/;
const APPLOVIN_AD_UNIT_ID = /^[0-9a-f]{16}$/i;

export type AppLovinBannerConfig = { sdkKey: string; bannerUnitId: string };

/**
 * AppLovin MAX banner settings from EAS env, or null when the SDK key or this platform's
 * banner unit is missing or malformed (banners then show the temporary in-house ad).
 */
export function appLovinBannerConfig(): AppLovinBannerConfig | null {
  const sdkKey = clean(process.env.EXPO_PUBLIC_APPLOVIN_SDK_KEY);
  const bannerUnitId = clean(
    Platform.OS === 'ios'
      ? process.env.EXPO_PUBLIC_APPLOVIN_IOS_BANNER_ID
      : process.env.EXPO_PUBLIC_APPLOVIN_ANDROID_BANNER_ID,
  );
  if (!sdkKey || !bannerUnitId || !APPLOVIN_SDK_KEY.test(sdkKey) || !APPLOVIN_AD_UNIT_ID.test(bannerUnitId)) {
    return null;
  }
  return { sdkKey, bannerUnitId };
}

/**
 * Real AdMob unit IDs from EAS env (interstitials only; banners use AppLovin MAX). When a unit is unset, the caller falls back to Google's
 * test unit, so TestFlight builds never serve live ads by accident.
 * `process.env.EXPO_PUBLIC_*` must be read with static property access so Expo can inline it.
 */
export function configuredAdUnits(): AdUnitIds {
  if (Platform.OS === 'ios') {
    return {
      interstitial: clean(process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID),
    };
  }
  return {
    interstitial: clean(process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID),
  };
}
