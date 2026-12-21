import { ADS_SUPPORTED, configuredAdUnits } from './adsConfig';

type GoogleMobileAdsModule = typeof import('react-native-google-mobile-ads');

let cached: GoogleMobileAdsModule | null | undefined;

/** Loads the native module lazily so Expo Go and web keep running without it. */
export function getGoogleMobileAds(): GoogleMobileAdsModule | null {
  if (cached !== undefined) {
    return cached;
  }
  if (!ADS_SUPPORTED) {
    cached = null;
    return cached;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('react-native-google-mobile-ads') as GoogleMobileAdsModule;
  } catch (error) {
    console.warn('[biboystories:ads] Google Mobile Ads unavailable', error);
    cached = null;
  }
  return cached;
}

export function bannerUnitId(ads: GoogleMobileAdsModule): string {
  return __DEV__ ? ads.TestIds.ADAPTIVE_BANNER : (configuredAdUnits().banner ?? ads.TestIds.ADAPTIVE_BANNER);
}

export function interstitialUnitId(ads: GoogleMobileAdsModule): string {
  return __DEV__ ? ads.TestIds.INTERSTITIAL : (configuredAdUnits().interstitial ?? ads.TestIds.INTERSTITIAL);
}
