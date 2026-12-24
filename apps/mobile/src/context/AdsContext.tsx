import {
  getTrackingPermissionsAsync,
  isAvailable as isTrackingAvailable,
  PermissionStatus,
  requestTrackingPermissionsAsync,
} from 'expo-tracking-transparency';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform, StatusBar } from 'react-native';

import { appLovinBannerConfig, INTERSTITIAL_EVERY_N_PLAYS, INTERSTITIAL_MIN_INTERVAL_MS } from '@/ads/adsConfig';
import { getAppLovinMax } from '@/ads/appLovinMax';
import { getGoogleMobileAds, interstitialUnitId } from '@/ads/googleMobileAds';

type InterstitialAdInstance = ReturnType<
  NonNullable<ReturnType<typeof getGoogleMobileAds>>['InterstitialAd']['createForAdRequest']
>;

type AdsContextValue = {
  /** True once consent is resolved and the Google Mobile Ads SDK (interstitials) is initialized. */
  ready: boolean;
  /** True once the AppLovin MAX SDK (banners) is initialized. */
  bannerReady: boolean;
  /**
   * Runs `action` immediately, or after a frequency-capped interstitial closes.
   * `beforeShow` runs only when an interstitial is about to cover the screen.
   */
  runAfterInterstitial: (action: () => void, beforeShow?: () => void) => void;
};

const AdsContext = createContext<AdsContextValue | null>(null);

async function resolveConsent(ads: NonNullable<ReturnType<typeof getGoogleMobileAds>>): Promise<boolean> {
  let canRequestAds = false;
  try {
    ({ canRequestAds } = await ads.AdsConsent.gatherConsent());
  } catch (error) {
    console.warn('[biboystories:ads] consent gathering failed', error);
    try {
      ({ canRequestAds } = await ads.AdsConsent.getConsentInfo());
    } catch {
      canRequestAds = false;
    }
  }

  if (Platform.OS === 'ios' && isTrackingAvailable()) {
    try {
      const { status } = await getTrackingPermissionsAsync();
      if (status === PermissionStatus.UNDETERMINED) {
        await requestTrackingPermissionsAsync();
      }
    } catch (error) {
      console.warn('[biboystories:ads] tracking permission request failed', error);
    }
  }

  return canRequestAds;
}

/** Starts AppLovin MAX for banners, passing on the consent gathered through Google's UMP form. */
async function initializeAppLovin(hasUserConsent: boolean): Promise<boolean> {
  const config = appLovinBannerConfig();
  const max = getAppLovinMax();
  if (!config || !max) {
    return false;
  }
  try {
    max.Privacy.setHasUserConsent(hasUserConsent);
    await max.AppLovinMAX.initialize(config.sdkKey);
    return true;
  } catch (error) {
    console.warn('[biboystories:ads] AppLovin MAX initialization failed', error);
    return false;
  }
}

export function AdsProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [bannerReady, setBannerReady] = useState(false);
  const interstitialRef = useRef<InterstitialAdInstance | null>(null);
  const interstitialLoadedRef = useRef(false);
  const pendingActionRef = useRef<(() => void) | null>(null);
  const playCountRef = useRef(0);
  const lastShownAtRef = useRef(0);

  useEffect(() => {
    const ads = getGoogleMobileAds();
    if (!ads) {
      return;
    }
    let cancelled = false;
    const unsubscribers: (() => void)[] = [];

    const flushPending = () => {
      const action = pendingActionRef.current;
      pendingActionRef.current = null;
      action?.();
    };

    void (async () => {
      const canRequestAds = await resolveConsent(ads);
      if (cancelled) {
        return;
      }
      void initializeAppLovin(canRequestAds).then((initialized) => {
        if (!cancelled && initialized) {
          setBannerReady(true);
        }
      });
      if (!canRequestAds) {
        return;
      }
      try {
        await ads.default().initialize();
      } catch (error) {
        console.warn('[biboystories:ads] SDK initialization failed', error);
        return;
      }
      if (cancelled) {
        return;
      }
      setReady(true);

      if (INTERSTITIAL_EVERY_N_PLAYS <= 0) {
        return;
      }
      const interstitial = ads.InterstitialAd.createForAdRequest(interstitialUnitId(ads));
      interstitialRef.current = interstitial;
      unsubscribers.push(
        interstitial.addAdEventListener(ads.AdEventType.LOADED, () => {
          interstitialLoadedRef.current = true;
        }),
        interstitial.addAdEventListener(ads.AdEventType.OPENED, () => {
          if (Platform.OS === 'ios') {
            StatusBar.setHidden(true);
          }
        }),
        interstitial.addAdEventListener(ads.AdEventType.CLOSED, () => {
          if (Platform.OS === 'ios') {
            StatusBar.setHidden(false);
          }
          interstitialLoadedRef.current = false;
          interstitial.load();
          flushPending();
        }),
        interstitial.addAdEventListener(ads.AdEventType.ERROR, (error) => {
          console.warn('[biboystories:ads] interstitial error', error);
          interstitialLoadedRef.current = false;
          flushPending();
        }),
      );
      interstitial.load();
    })();

    return () => {
      cancelled = true;
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      interstitialRef.current = null;
    };
  }, []);

  const runAfterInterstitial = useCallback((action: () => void, beforeShow?: () => void) => {
    playCountRef.current += 1;
    const interstitial = interstitialRef.current;
    const due =
      INTERSTITIAL_EVERY_N_PLAYS > 0 &&
      playCountRef.current % INTERSTITIAL_EVERY_N_PLAYS === 0 &&
      Date.now() - lastShownAtRef.current >= INTERSTITIAL_MIN_INTERVAL_MS;

    if (!interstitial || !interstitialLoadedRef.current || !due) {
      action();
      return;
    }

    beforeShow?.();
    pendingActionRef.current = action;
    lastShownAtRef.current = Date.now();
    interstitial.show().catch((error: unknown) => {
      console.warn('[biboystories:ads] interstitial show failed', error);
      const pending = pendingActionRef.current;
      pendingActionRef.current = null;
      pending?.();
    });
  }, []);

  const value = useMemo<AdsContextValue>(
    () => ({ ready, bannerReady, runAfterInterstitial }),
    [ready, bannerReady, runAfterInterstitial],
  );

  return <AdsContext.Provider value={value}>{children}</AdsContext.Provider>;
}

export function useAds(): AdsContextValue {
  const value = useContext(AdsContext);
  if (!value) {
    throw new Error('useAds must be used within AdsProvider');
  }
  return value;
}
