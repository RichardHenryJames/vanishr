import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Build-time configuration. Every `process.env.EXPO_PUBLIC_*` below is inlined by Metro, so an OTA export carries the values it was
 * exported with: scripts/ota-gate.cjs exports with the same environment the binary was built with. The web host comes from
 * app.config.ts `extra` (it is not an EXPO_PUBLIC_ variable); after an OTA that is the manifest's public config, which ota-gate
 * publishes from the same environment.
 */
const appEnv = (process.env.EXPO_PUBLIC_APP_ENV ?? 'development') as 'development' | 'preview' | 'production';
const rawApi = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

const defaultApi = appEnv === 'production' ? '' : 'http://10.0.2.2:8080';
const webBaseUrl = (process.env.EXPO_PUBLIC_WEB_BASE_URL ?? '').replace(/\/+$/, '');
const extra = (Constants.expoConfig?.extra ?? {}) as { webHost?: unknown };

export function hostOf(url: string): string {
  return /^https?:\/\/([^/?#:]+)/i.exec(url)?.[1]?.toLowerCase() ?? '';
}

export const env = {
  appEnv,
  isProduction: appEnv === 'production',
  /** True only for non-production builds started with EXPO_PUBLIC_API_URL=mock (local fixtures, no network). */
  mockApi: appEnv !== 'production' && rawApi === 'mock',
  apiUrl: rawApi === '' || rawApi === 'mock' ? defaultApi : rawApi,
  webBaseUrl,
  webHost: (typeof extra.webHost === 'string' && extra.webHost ? extra.webHost : hostOf(webBaseUrl)).toLowerCase(),
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
  privacyUrl: process.env.EXPO_PUBLIC_PRIVACY_URL ?? '',
  termsUrl: process.env.EXPO_PUBLIC_TERMS_URL ?? '',
  /** Where "Update required" sends people (store listing or download page). Defaults to the platform store. */
  storeUrl: process.env.EXPO_PUBLIC_STORE_URL ?? '',
  adsEnabledAtBuild: process.env.EXPO_PUBLIC_FEATURE_ADS !== 'off',
  admob: {
    banner: (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER : process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER) ?? '',
    interstitial: (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL : process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL) ?? '',
    native: (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_IOS_NATIVE : process.env.EXPO_PUBLIC_ADMOB_ANDROID_NATIVE) ?? '',
  },
} as const;

export const isDevSurface = __DEV__ || appEnv !== 'production';
