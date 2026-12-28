/**
 * IRL Around Android additions that no Expo plugin covers.
 *
 * Cleartext HTTP: store builds (profile production-play / production-apk) contain no cleartext allowance at all. Every other build
 * permits cleartext ONLY to the emulator host aliases (10.0.2.2, localhost, 127.0.0.1) so a developer's API on http://10.0.2.2:8080 works.
 * This is a native change, so it is part of the fingerprint like every plugin.
 */
const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');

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

module.exports = function withIrlAndroid(config) {
  return isStore ? config : withDevCleartext(config);
};
