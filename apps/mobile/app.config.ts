import fs from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * IRL Around Expo configuration. Everything that differs per build comes from the environment, so one file serves
 * development, preview, the Play bundle and the direct APK. Variables are listed in `.env.example` and docs/irl/OTA.md.
 *
 * Anything in here that touches the native layer (plugins, permissions, scheme, associated domains, update URL, certificate)
 * changes the native fingerprint, which is the runtime version: changing it needs a new store build, never an OTA.
 */

const VERSION = '1.0.0';
const VERSION_CODE = 100; // legacy native chat app was 57; the Expo app replaces it on the same Play listing
const ANDROID_PACKAGE = 'app.vanishr.android';
const IOS_BUNDLE_ID = 'app.irlaround.ios';
const EAS_PROJECT_ID = process.env.IRL_EAS_PROJECT_ID || '0689e966-421e-4dcc-a48e-961dbd9233b0'; // @richardhenryjames/irl-around (created with `eas init`)
const EAS_OWNER = 'richardhenryjames';

const PLACEHOLDER_HOST = 'irl-web-host.invalid';
// Google's published sample AdMob application ids: safe for every non-production build.
const TEST_ADMOB_APP_ID = { android: 'ca-app-pub-3940256099942544~3347511713', ios: 'ca-app-pub-3940256099942544~1458002511' };

type Profile = 'development' | 'preview' | 'production-play' | 'production-apk';

function resolveProfile(): Profile {
  const raw = process.env.IRL_BUILD_PROFILE || process.env.EAS_BUILD_PROFILE || '';
  if (raw === 'production-play' || raw === 'production-apk' || raw === 'preview' || raw === 'development') return raw;
  return process.env.EXPO_PUBLIC_APP_ENV === 'production' ? 'production-play' : 'development';
}

const profile = resolveProfile();
const isStoreProfile = profile === 'production-play' || profile === 'production-apk';
const appEnv = process.env.EXPO_PUBLIC_APP_ENV || (isStoreProfile ? 'production' : profile === 'preview' ? 'preview' : 'development');
const channel = process.env.IRL_UPDATES_CHANNEL || (isStoreProfile ? (profile === 'production-apk' ? 'production' : 'production-play') : profile);
const provider = (process.env.IRL_UPDATES_PROVIDER || 'self') as 'self' | 'eas';
const apiRaw = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
/** `mock` means local fixtures (non-production only): there is no server to derive an update URL from. */
const apiUrl = apiRaw === 'mock' ? '' : apiRaw;
const webHost = (process.env.IRL_WEB_HOST ?? '').trim().toLowerCase();
const certPath = process.env.IRL_UPDATES_CERT_PATH || './certs/irl-ota.crt';

function fail(message: string): never {
  throw new Error(`[irl app.config] ${message}`);
}

if (provider !== 'self' && provider !== 'eas') fail(`IRL_UPDATES_PROVIDER must be "self" or "eas", got "${provider}"`);

const hostIsPlaceholder = webHost === '' || webHost === PLACEHOLDER_HOST || webHost.endsWith('.invalid') || webHost.includes('example.');
if (isStoreProfile) {
  if (hostIsPlaceholder) fail('IRL_WEB_HOST is not set (or is a placeholder). It is baked into Android App Links and iOS associated domains, so a store build needs the real Azure Container Apps hostname.');
  if (!/^[a-z0-9.-]+$/.test(webHost)) fail('IRL_WEB_HOST must be a bare hostname such as irl-web.example.azurecontainerapps.io');
  if (!apiUrl.startsWith('https://')) fail('EXPO_PUBLIC_API_URL must be an https URL in a store build (cleartext is only allowed in development builds).');
  if (appEnv !== 'production') fail('EXPO_PUBLIC_APP_ENV must be "production" in a store build.');
}

const updatesUrl = (() => {
  if (process.env.IRL_UPDATES_URL) return process.env.IRL_UPDATES_URL;
  if (provider === 'eas') return EAS_PROJECT_ID ? `https://u.expo.dev/${EAS_PROJECT_ID}` : undefined;
  return apiUrl ? `${apiUrl}/v1/ota/manifest` : undefined;
})();

const certAbsolute = path.resolve(__dirname, certPath);
const hasCertificate = fs.existsSync(certAbsolute);
const signUpdates = provider === 'self';
if (isStoreProfile) {
  if (!updatesUrl) fail('No update URL: set EXPO_PUBLIC_API_URL (provider self) or IRL_EAS_PROJECT_ID (provider eas).');
  if (signUpdates && !hasCertificate) fail(`Code-signing certificate not found at ${certPath}. Run scripts/ota-self/gen-signing-key.mjs and copy the PUBLIC certificate there.`);
}

const androidAdsAppId = process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID || TEST_ADMOB_APP_ID.android;
const iosAdsAppId = process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID || TEST_ADMOB_APP_ID.ios;
if (isStoreProfile && !process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID && process.env.EXPO_PUBLIC_FEATURE_ADS !== 'off') {
  fail('EXPO_PUBLIC_ADMOB_ANDROID_APP_ID is not set. A store build must carry the real AdMob application id (or set EXPO_PUBLIC_FEATURE_ADS=off).');
}

/**
 * Firebase config files (FCM push, Google sign-in) stay outside this folder and are referenced by path only. The path is made
 * relative to the project so the fingerprint is the same whatever drive or directory the build runs from.
 */
function firebaseFile(name: 'IRL_GOOGLE_SERVICES_JSON' | 'IRL_GOOGLE_SERVICES_PLIST'): string | undefined {
  const raw = process.env[name]?.trim();
  if (!raw) return undefined;
  const absolute = path.resolve(__dirname, raw);
  if (!fs.existsSync(absolute)) fail(`${name} points to a file that does not exist.`);
  return path.relative(__dirname, absolute).replace(/\\/g, '/');
}
const googleServicesAndroid = firebaseFile('IRL_GOOGLE_SERVICES_JSON');
const googleServicesIos = firebaseFile('IRL_GOOGLE_SERVICES_PLIST');

const midnight = '#171A2C';
const ivory = '#F4F1EA';
const lime = '#B8F36B';

/** Fonts are embedded in the binary (native contract); the family name on Android is the file name, as in tokens.ts. */
const FONT_FILES = ['400Regular', '500Medium', '600SemiBold', '700Bold', '800ExtraBold'].flatMap((w) => [
  `./node_modules/@expo-google-fonts/manrope/${w}/Manrope_${w}.ttf`,
  `./node_modules/@expo-google-fonts/noto-sans-devanagari/${w}/NotoSansDevanagari_${w}.ttf`,
]);

const linkPaths = [
  { pathPattern: '/.*/events/.*' },
  { pathPattern: '/.*/venues/.*' },
  { pathPattern: '/.*/communities/.*' },
  { pathPrefix: '/p/' },
  { pathPrefix: '/u/' },
  { pathPrefix: '/o/' },
  { pathPrefix: '/collections/' },
];

export default ({ config }: ConfigContext): ExpoConfig => {
  const dev = !isStoreProfile && profile !== 'preview';
  const plugins: NonNullable<ExpoConfig['plugins']> = [
    ['expo-router', { root: 'src/app' }],
    [
      'expo-splash-screen',
      {
        image: './assets/brand/splash-icon.png',
        imageWidth: 168,
        resizeMode: 'contain',
        backgroundColor: ivory,
        dark: { image: './assets/brand/splash-icon-dark.png', backgroundColor: midnight },
      },
    ],
    // compileSdk 37 is what Expo SDK 59 / React Native 0.89 libraries require; targetSdk stays at the Play requirement.
    ['expo-build-properties', { android: { compileSdkVersion: 37, targetSdkVersion: 36, minSdkVersion: 26, enableMinifyInReleaseBuilds: true, enableShrinkResourcesInReleaseBuilds: true } }],
    ['expo-location', { locationWhenInUsePermission: 'IRL Around uses your approximate location only while you use the app, to show places and events near you. It is never stored.', isAndroidBackgroundLocationEnabled: false, isIosBackgroundLocationEnabled: false }],
    ['expo-image-picker', { photosPermission: 'IRL Around reads the photo you choose for your profile or an event cover. It never reads other photos.', cameraPermission: false, microphonePermission: false }],
    ['expo-calendar', { calendarPermission: 'IRL Around adds the plans you choose to your calendar.', remindersPermission: false }],
    ['expo-notifications', { icon: './assets/brand/notification-icon.png', color: lime, defaultChannel: 'irl_default' }],
    ['expo-secure-store', { configureAndroidBackup: true, faceIDPermission: false }],
    ['expo-font', { fonts: FONT_FILES }],
    'expo-web-browser',
    'expo-apple-authentication',
    ['react-native-google-mobile-ads', { androidAppId: androidAdsAppId, iosAppId: iosAdsAppId, delayAppMeasurementInit: true, userTrackingUsageDescription: 'IRL Around uses this to show ads that are more relevant to you. You can say no and still use everything.' }],
    '@maplibre/maplibre-react-native',
    './plugins/withIrlAndroid',
  ];
  if (process.env.IRL_GOOGLE_IOS_URL_SCHEME) {
    plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: process.env.IRL_GOOGLE_IOS_URL_SCHEME }]);
  }

  const updates: NonNullable<ExpoConfig['updates']> = {
    enabled: true,
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
    requestHeaders: { 'expo-channel-name': channel },
    ...(updatesUrl ? { url: updatesUrl } : {}),
    ...(signUpdates && hasCertificate
      ? { codeSigningCertificate: certPath, codeSigningMetadata: { keyid: 'main', alg: 'rsa-v1_5-sha256' as const } }
      : {}),
  };

  return {
    ...config,
    name: 'IRL Around',
    slug: 'irl-around',
    owner: EAS_OWNER,
    version: VERSION,
    scheme: 'irlaround',
    platforms: ['android', 'ios'],
    orientation: 'portrait',
    icon: './assets/brand/icon.png',
    userInterfaceStyle: 'automatic',
    backgroundColor: ivory,
    runtimeVersion: { policy: 'fingerprint' },
    updates,
    ios: {
      bundleIdentifier: IOS_BUNDLE_ID,
      supportsTablet: false,
      usesAppleSignIn: true,
      associatedDomains: hostIsPlaceholder ? [] : [`applinks:${webHost}`],
      // Instagram Stories sharing (react-native-share) needs the schemes declared.
      infoPlist: { ITSAppUsesNonExemptEncryption: false, LSApplicationQueriesSchemes: ['instagram', 'instagram-stories'] },
      config: { usesNonExemptEncryption: false },
      ...(googleServicesIos ? { googleServicesFile: googleServicesIos } : {}),
    },
    android: {
      package: ANDROID_PACKAGE,
      versionCode: VERSION_CODE,
      ...(googleServicesAndroid ? { googleServicesFile: googleServicesAndroid } : {}),
      adaptiveIcon: {
        foregroundImage: './assets/brand/adaptive-foreground.png',
        backgroundImage: './assets/brand/adaptive-background.png',
        backgroundColor: '#FF8A4C',
        monochromeImage: './assets/brand/adaptive-monochrome.png',
      },
      predictiveBackGestureEnabled: true,
      permissions: ['INTERNET', 'ACCESS_NETWORK_STATE', 'VIBRATE'],
      blockedPermissions: [
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.CAMERA',
        'android.permission.RECORD_AUDIO',
        'android.permission.READ_CALENDAR',
        'android.permission.WRITE_CALENDAR',
        'android.permission.ACCESS_BACKGROUND_LOCATION',
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_MEDIA_VIDEO',
        'android.permission.READ_MEDIA_AUDIO',
      ],
      intentFilters: hostIsPlaceholder
        ? []
        : [
            {
              action: 'VIEW',
              autoVerify: true,
              category: ['BROWSABLE', 'DEFAULT'],
              data: linkPaths.map((p) => ({ scheme: 'https', host: webHost, ...p })),
            },
          ],
    },
    plugins,
    experiments: { typedRoutes: true },
    extra: {
      appEnv,
      profile,
      updatesChannel: channel,
      updatesProvider: provider,
      webHost: hostIsPlaceholder ? undefined : webHost,
      devBuild: dev,
      ...(EAS_PROJECT_ID ? { eas: { projectId: EAS_PROJECT_ID } } : {}),
    },
  };
};
