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
  banner: string | undefined;
  interstitial: string | undefined;
};

function clean(value: string | undefined): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function parseCount(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * Real AdMob unit IDs from EAS env. When a unit is unset, the caller falls back to Google's
 * test unit, so TestFlight builds never serve live ads by accident.
 * `process.env.EXPO_PUBLIC_*` must be read with static property access so Expo can inline it.
 */
export function configuredAdUnits(): AdUnitIds {
  if (Platform.OS === 'ios') {
    return {
      banner: clean(process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER_ID),
      interstitial: clean(process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID),
    };
  }
  return {
    banner: clean(process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID),
    interstitial: clean(process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID),
  };
}
