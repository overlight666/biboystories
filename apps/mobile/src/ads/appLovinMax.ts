import { ADS_SUPPORTED } from './adsConfig';

type AppLovinMaxModule = typeof import('react-native-applovin-max');

let cached: AppLovinMaxModule | null | undefined;

/** Loads the AppLovin MAX native module lazily so Expo Go and web keep running without it. */
export function getAppLovinMax(): AppLovinMaxModule | null {
  if (cached !== undefined) {
    return cached;
  }
  if (!ADS_SUPPORTED) {
    cached = null;
    return cached;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('react-native-applovin-max') as AppLovinMaxModule;
  } catch (error) {
    console.warn('[biboystories:ads] AppLovin MAX unavailable', error);
    cached = null;
  }
  return cached;
}
