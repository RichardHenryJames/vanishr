/**
 * IRL Around Android additions that no Expo plugin covers.
 *
 * Cleartext HTTP: store builds (profile production-play / production-apk) contain no cleartext allowance at all. Every other build
 * permits cleartext ONLY to the emulator host aliases (10.0.2.2, localhost, 127.0.0.1) so a developer's API on http://10.0.2.2:8080 works.
 * This is a native change, so it is part of the fingerprint like every plugin.
 */
const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withAppBuildGradle, withDangerousMod, withGradleProperties, AndroidConfig } = require('expo/config-plugins');

const profile = process.env.IRL_BUILD_PROFILE || process.env.EAS_BUILD_PROFILE || '';
const isStore = profile === 'production-play' || profile === 'production-apk' || process.env.EXPO_PUBLIC_APP_ENV === 'production';

const DEV_NETWORK_CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">10.0.2.2</domain>
        <domain includeSubdomains="false">localhost</domain>
        <domain includeSubdomains="false">127.0.0.1</domain>
    </domain-config>
</network-security-config>
`;

function withDevCleartext(config) {
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const dir = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'network_security_config.xml'), DEV_NETWORK_CONFIG);
      return cfg;
    },
  ]);
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    return cfg;
  });
}

/** Android 11+ package visibility: without this, sharing to Instagram Stories cannot see that Instagram is installed. */
function withShareTargets(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.queries = manifest.queries ?? [{}];
    const queries = manifest.queries[0];
    queries.package = queries.package ?? [];
    if (!queries.package.some((p) => p.$['android:name'] === 'com.instagram.android')) {
      queries.package.push({ $: { 'android:name': 'com.instagram.android' } });
    }
    return cfg;
  });
}

/**
 * Release signing from the environment, as the legacy app did it. The Gradle text is the same whatever the environment holds,
 * so signing never changes the fingerprint. Without the variables a release build keeps the debug keystore and says so loudly.
 */
const SIGNING = `
// irl-release-signing
def irlKeystore = System.getenv('IRL_SIGNING_KEYSTORE')
def irlPassword = System.getenv('IRL_SIGNING_PASSWORD')
if (irlKeystore) {
    if (!irlPassword) throw new GradleException('IRL_SIGNING_PASSWORD is required with IRL_SIGNING_KEYSTORE.')
    android.signingConfigs.create('irlRelease') {
        storeFile file(irlKeystore)
        storePassword irlPassword
        keyAlias System.getenv('IRL_SIGNING_ALIAS') ?: 'vanishr-release'
        keyPassword irlPassword
    }
    android.buildTypes.release.signingConfig = android.signingConfigs.irlRelease
} else {
    gradle.taskGraph.whenReady { graph ->
        if (graph.allTasks.any { it.name in ['assembleRelease', 'bundleRelease'] }) {
            logger.warn('\\n!!! IRL: this release build is signed with the DEBUG keystore. TEST ONLY, never upload or distribute it. !!!\\n')
        }
    }
}
`;

function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes('// irl-release-signing')) cfg.modResults.contents += SIGNING;
    return cfg;
  });
}

/**
 * Gradle settings the release build needs: R8 runs out of the default 512 MB metaspace. On Windows with long paths off (260
 * characters) Expo's CMAKE_OBJECT_PATH_MAX of 1024 makes ninja fail on deeply nested object files; below 250 CMake hashes long
 * names instead. Neither changes what ends up in the app.
 */
function withGradleSettings(config) {
  return withGradleProperties(config, (cfg) => {
    const settings = { 'org.gradle.jvmargs': '-Xmx4096m -XX:MaxMetaspaceSize=1024m' };
    if (process.platform === 'win32') settings['expo.android.cmakeObjectPathMax'] = '240';
    cfg.modResults = cfg.modResults.filter((item) => !(item.type === 'property' && item.key in settings));
    for (const [key, value] of Object.entries(settings)) cfg.modResults.push({ type: 'property', key, value });
    return cfg;
  });
}

module.exports = function withIrlAndroid(config) {
  const shared = withGradleSettings(withReleaseSigning(withShareTargets(config)));
  return isStore ? shared : withDevCleartext(shared);
};
