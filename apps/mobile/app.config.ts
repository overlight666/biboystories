import type { ConfigContext, ExpoConfig } from 'expo/config';

// Google's public sample AdMob app IDs. They only serve test ads; set ADMOB_IOS_APP_ID /
// ADMOB_ANDROID_APP_ID in EAS env to your real AdMob app IDs before going live.
const SAMPLE_IOS_APP_ID = 'ca-app-pub-3940256099942544~1458002511';
const SAMPLE_ANDROID_APP_ID = 'ca-app-pub-3940256099942544~3347511713';

const TRACKING_PERMISSION =
  'Biboy Stories uses this identifier to show you more relevant ads, which keep the stories free.';

// Google's advised SKAdNetwork IDs: https://developers.google.com/admob/ios/3p-skadnetworks
const SK_AD_NETWORK_ITEMS = [
  'cstr6suwn9.skadnetwork',
  '4fzdc2evr5.skadnetwork',
  '2fnua5tdw4.skadnetwork',
  'ydx93a7ass.skadnetwork',
  'p78axxw29g.skadnetwork',
  'v72qych5uu.skadnetwork',
  'ludvb6z3bs.skadnetwork',
  'cp8zw746q7.skadnetwork',
  '3sh42y64q3.skadnetwork',
  'c6k4g5qg8m.skadnetwork',
  's39g8k73mm.skadnetwork',
  'wg4vff78zm.skadnetwork',
  '3qy4746246.skadnetwork',
  'f38h382jlk.skadnetwork',
  'hs6bdukanm.skadnetwork',
  'mlmmfzh3r3.skadnetwork',
  'v4nxqhlyqp.skadnetwork',
  'wzmmz9fp6w.skadnetwork',
  'su67r6k2v3.skadnetwork',
  'yclnxrl5pm.skadnetwork',
  't38b2kh725.skadnetwork',
  '7ug5zh24hu.skadnetwork',
  'gta9lk7p23.skadnetwork',
  'vutu7akeur.skadnetwork',
  'y5ghdn5j9k.skadnetwork',
  'v9wttpbfk9.skadnetwork',
  'n38lu8286q.skadnetwork',
  '47vhws6wlr.skadnetwork',
  'kbd757ywx3.skadnetwork',
  '9t245vhmpl.skadnetwork',
  'a2p9lx4jpn.skadnetwork',
  '22mmun2rn5.skadnetwork',
  '44jx6755aq.skadnetwork',
  'k674qkevps.skadnetwork',
  '4468km3ulz.skadnetwork',
  '2u9pt9hc89.skadnetwork',
  '8s468mfl3y.skadnetwork',
  'klf5c3l5u5.skadnetwork',
  'ppxm28t8ap.skadnetwork',
  'kbmxgpxpgc.skadnetwork',
  'uw77j35x4d.skadnetwork',
  '578prtvx9j.skadnetwork',
  '4dzt52r2t5.skadnetwork',
  'tl55sbb4fm.skadnetwork',
  'c3frkrj4fj.skadnetwork',
  'e5fvkxwrpn.skadnetwork',
  '8c4e2ghe7u.skadnetwork',
  '3rd42ekr43.skadnetwork',
  '97r2b46745.skadnetwork',
  '3qcr597p9d.skadnetwork',
];

function env(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value ? value : fallback;
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? 'Biboy Stories',
  slug: config.slug ?? 'biboystories',
  plugins: [
    ...(config.plugins ?? []),
    [
      'react-native-google-mobile-ads',
      {
        iosAppId: env('ADMOB_IOS_APP_ID', SAMPLE_IOS_APP_ID),
        androidAppId: env('ADMOB_ANDROID_APP_ID', SAMPLE_ANDROID_APP_ID),
        delayAppMeasurementInit: true,
        userTrackingUsageDescription: TRACKING_PERMISSION,
        skAdNetworkItems: SK_AD_NETWORK_ITEMS,
      },
    ],
    ['expo-tracking-transparency', { userTrackingPermission: TRACKING_PERMISSION }],
    [
      'expo-build-properties',
      {
        android: {
          // R8 strips WorkManager's generated Room database (pulled in by the ad SDKs),
          // which crashes release builds on launch.
          extraProguardRules: [
            '-keep class com.google.android.gms.internal.consent_sdk.** { *; }',
            '-keep class androidx.work.** { *; }',
            '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
            '-keep class androidx.room.** { *; }',
          ].join('\n'),
        },
      },
    ],
  ],
});
