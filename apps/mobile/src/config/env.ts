import { Platform } from 'react-native';

/**
 * Build-time configuration. Every `process.env.EXPO_PUBLIC_*` below is inlined by Metro, so an OTA export carries the values it was
 * exported with: scripts/ota-gate.cjs exports with the same environment the binary was built with.
 */
const appEnv = (process.env.EXPO_PUBLIC_APP_ENV ?? 'development') as 'development' | 'preview' | 'production';
const rawApi = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

const defaultApi = appEnv === 'production' ? '' : 'http://10.0.2.2:8080';

export const env = {
  appEnv,
  isProduction: appEnv === 'production',
  /** True only for non-production builds started with EXPO_PUBLIC_API_URL=mock (local fixtures, no network). */
  mockApi: appEnv !== 'production' && rawApi === 'mock',
  apiUrl: rawApi === '' || rawApi === 'mock' ? defaultApi : rawApi,
  webBaseUrl: (process.env.EXPO_PUBLIC_WEB_BASE_URL ?? '').replace(/\/+$/, ''),
  webHost: (process.env.IRL_WEB_HOST ?? '').toLowerCase(),
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
  privacyUrl: process.env.EXPO_PUBLIC_PRIVACY_URL ?? '',
  termsUrl: process.env.EXPO_PUBLIC_TERMS_URL ?? '',
  adsEnabledAtBuild: process.env.EXPO_PUBLIC_FEATURE_ADS !== 'off',
  admob: {
    banner: (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER : process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER) ?? '',
    interstitial: (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL : process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL) ?? '',
    native: (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_IOS_NATIVE : process.env.EXPO_PUBLIC_ADMOB_ANDROID_NATIVE) ?? '',
  },
} as const;

export const isDevSurface = __DEV__ || appEnv !== 'production';
