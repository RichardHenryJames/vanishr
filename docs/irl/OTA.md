# IRL Around app: over-the-air updates and releases (runbook)

The whole app (screens, logic, styles, text, JavaScript assets) updates over the air (OTA). People never reinstall for normal
changes. A **store build** is needed only when the native part changes.

* Server side (our own update server, the protocol, keys, `publish.mjs`): [OTA-SERVER.md](OTA-SERVER.md).
* App code: `apps/mobile/src/updates/`, About screen `src/app/settings/about.tsx`.
* Tools: `scripts/ota-update.ps1` (publish), `apps/mobile/scripts/ota-gate.cjs`, `ota-rollback.cjs`, `build-aab-local.cjs`,
  `verify-aab.ps1`, `release-env.cjs` (the one place that defines a build environment).

## 1. OTA or store build?

The **runtime version** is Expo's fingerprint of everything native. An update reaches only binaries with the same runtime, so a
native change can never break an installed app: it simply needs a new store build.

```powershell
cd apps\mobile
node scripts\ota-gate.cjs fingerprint --profile production-play --env-file .env.production.local
# compare with ota-runtimes.json: listed -> OTA is possible; not listed -> store build
```

| OTA is enough | Needs a store build |
|---|---|
| Screens, components, navigation, styles, animations | Adding, removing or upgrading a native module, Expo SDK or React Native |
| Text (`src/i18n`, `src/content`), JS-imported images | `app.config.ts`: permissions, plugins, scheme, package id, App Links host, splash, icons, embedded fonts |
| API calls, business logic, feature flags | Update URL, code-signing certificate, update provider, **the API origin** (`EXPO_PUBLIC_API_URL` is part of the update URL) |
| Ad unit ids, web URL and other `EXPO_PUBLIC_*` values the config does not use (see `--allow-env-change`) | AdMob **app** id, Firebase files, `plugins/*`, the `scripts` block of `package.json`, `apps/mobile/.gitignore` |

The last row lists things that look harmless but are part of the fingerprint: check after any such change.

## 2. The native contract (frozen for 1.0)

Present in the first store build so later features can ship over the air:
expo-updates, application, constants, device, localization, linking, web-browser, secure-store, notifications, location
(foreground only), image, image-picker (library only), image-manipulator, calendar (system editor), clipboard, haptics, font,
splash-screen, status-bar, system-ui, file-system, sharing, blur, linear-gradient, crypto, store-review, apple-authentication,
netinfo, async-storage, reanimated + worklets, gesture-handler, safe-area-context, screens, keyboard-controller, react-native-svg,
@shopify/react-native-skia, @shopify/flash-list, @maplibre/maplibre-react-native, react-native-google-mobile-ads,
@react-native-google-signin/google-signin, react-native-share (Instagram Stories), react-native-view-shot.
Dev builds have **About and updates > Open design kit > Run native checks**, which calls each module once.

## 3. Update server: self-hosted (default) or EAS

`IRL_UPDATES_PROVIDER` is baked into the binary at build time:

| | `self` (default) | `eas` |
|---|---|---|
| `updates.url` | `<API>/v1/ota/manifest` | `https://u.expo.dev/<projectId>` |
| Code signing | required (`certs/irl-ota.crt`, `keyid main`, `rsa-v1_5-sha256`) | EAS |
| Publish | `scripts/ota-self/publish.mjs` (publisher token) | global `eas-cli` |

Switching provider needs a store build. EAS project: `@richardhenryjames/irl-around` (free plan's update MAU is shared with
RefOpen).

### Channels and profiles (`eas.json`)

| Profile | Channel | Artifact | Used for |
|---|---|---|---|
| `production-play` | `production-play` | AAB | Google Play |
| `production-apk` | `production` | APK | direct download |
| `preview` | `preview` | APK | testers |
| `development` | `development` | debug | developers (a debug build loads from Metro and ignores OTAs) |

The channel travels in `updates.requestHeaders["expo-channel-name"]`. Without it a build never receives anything, so
`verify-aab.ps1` checks it (RefOpen lost a release to exactly this).

## 4. One-time setup (owner, before the first store build)

1. **Signing key** for self-hosted updates (details in OTA-SERVER.md):
   `node scripts\ota-self\gen-signing-key.mjs --out .secrets\ota --with-token`, put the private key and token hash on the server,
   **copy the public `irl-ota.crt` to `apps/mobile/certs/irl-ota.crt` and commit it**, and keep an offline backup of the key.
   A lost key means installed apps can never be updated again.
2. **App Links host**: `IRL_WEB_HOST` must be the final web hostname. Set the web app's `IRL_ANDROID_CERT_SHA256` (Play app
   signing and upload certificate fingerprints) and `IRL_APPLE_TEAM_ID` so `/.well-known/assetlinks.json` and
   `apple-app-site-association` are served.
3. **Release environment file** `apps/mobile/.env.production.local` (ignored by git), from `.env.example`: API URL (https),
   `IRL_WEB_HOST`, web URL, Google web client id, AdMob ids, `EXPO_PUBLIC_APP_ENV=production`.
4. **Upload keystore** (the legacy `app.vanishr.android` key): set `IRL_SIGNING_KEYSTORE`, `IRL_SIGNING_PASSWORD`,
   `IRL_SIGNING_ALIAS` in the shell that builds. Never commit them.
5. `google-services.json` at the repository root (ignored by git) for push and Google sign-in; it is picked up automatically.

## 5. Build a store binary

Local Gradle build, no EAS queue. JDK 17 and the Android SDK are required. On Windows, build from a short real path, for
example a git worktree at `C:\irl` (`git worktree add C:\irl <commit>`, then `npm ci`); a `subst` drive breaks React Native codegen.

```powershell
cd apps\mobile
node scripts\build-aab-local.cjs --profile production-play --env-file .env.production.local
# preview APK for testers (debug-signed unless the signing variables are set)
node scripts\build-aab-local.cjs --profile preview --env-file .env.preview.local
```

It checks the config, computes the runtime, does a Metro export as a syntax gate, runs `expo prebuild --clean`, asserts the
runtime did not change, builds, records the runtime in `ota-runtimes.json`, and runs `verify-aab.ps1` (package, version code
above 57, embedded runtime, update URL, channel header, certificate, permission allow-list, no cleartext, not debuggable, App
Links host, no sample data, signature). **Commit `ota-runtimes.json` after every build that ships.**

Versions: `VERSION` and `VERSION_CODE` in `app.config.ts`; raise the version code for every upload.

## 6. Publish an update

```powershell
$env:IRL_OTA_PUBLISH_TOKEN = Get-Content .secrets\ota\publish-token.txt -Raw   # self-hosted only; never echo it
# testers
powershell -File scripts\ota-update.ps1 -Environment dev  -Message "Fix the date strip" -EnvFile apps\mobile\.env.preview.local
# everyone (asks you to type yes)
powershell -File scripts\ota-update.ps1 -Environment prod -Message "Faster home feed" -EnvFile apps\mobile\.env.production.local
```

The script refuses when the tree is dirty (the whole tree for prod), production is not on `main` (`IRL_RELEASE_BRANCH`), the
runtime is not listed for the channel in `ota-runtimes.json`, or the environment differs from the one the binary was built with
(`-AllowEnvChange` when intended). It exports with the build's environment, publishes, **reads the update back from the server as
a device would** (signature included), and only then prints success. A record is appended to `apps/mobile/.irl-local/ota-publishes.jsonl`.

Before publishing anything that touches shared components, run the exported change on a device with a preview build first: a
green typecheck does not prove that a screen renders.

Manual steps (what the script runs): `ota-gate.cjs export <dir>` then `ota-gate.cjs publish <dir> <runtime> "<message>"`;
`ota-gate.cjs readback <runtime>` shows what is served now.

## 7. How the app behaves

* Checks on launch (native, no waiting: the app starts immediately) and when it returns to the foreground, at most every 30 minutes.
* Downloads in the background. The banner **Update ready, restart** appears; "Later" applies it on the next cold start.
* If a new update crashes while starting, expo-updates falls back to the last good bundle; About shows "recovered". Publish a fix
  (the broken update is not offered again to that device).
* **Update required** (blocking) appears only when the installed **binary** version is below `/v1/meta` `minAppVersion`.
* About and updates shows: app version and build (from the binary), embedded or downloaded, update id, channel, runtime, update
  date, bundle note (`src/updates/bundleNote.ts`), last check, and **Check for updates**.

**The binary-version trap:** after an OTA, `Constants.expoConfig.version` describes the JavaScript, not the installed app. Version
checks and anything shown to the person use `expo-application` (`nativeApplicationVersion`). Keep it that way.

## 8. Verify on a device

1. Install the store or preview build; open it once.
2. Publish. Open the app, wait about 30 s (download), close it fully (recents or `adb shell am force-stop app.vanishr.android`),
   open it again.
3. Settings > About and updates: **Update ID** changed, **Running: Downloaded update**, app version unchanged.
   A visible marker: change `BUNDLE_NOTE` in the commit you publish.
4. Logs: `adb logcat -s expo-updates` (or `adb logcat | findstr -i "expo-updates"`).

The client ignores updates created before the binary was built, so publish after building.

## 9. Roll back

```powershell
cd apps\mobile
node scripts\ota-rollback.cjs --profile production-play --runtime <runtime> --env-file .env.production.local            # previous update
node scripts\ota-rollback.cjs --profile production-play --runtime <runtime> --env-file .env.production.local --mode embedded
```

Self-hosted: it calls `scripts/ota-self/rollback.mjs` (which verifies the served result) and reads back. EAS: `--provider eas`
with `--group <last good group>` (republish) or `--mode embedded` (`eas update:roll-back-to-embedded`). Devices pick it up on the
second launch. Then fix forward with a new publish.

## 10. Local testing against a development server

Run the IRL API with the three `IRL_OTA_*` variables (OTA-SERVER.md). For an emulator build use an untracked certificate copy:

```powershell
cd apps\mobile
$env:IRL_UPDATES_URL = 'http://10.0.2.2:8080/v1/ota/manifest'
$env:IRL_UPDATES_CERT_PATH = './.irl-local/irl-ota.crt'     # relative to apps/mobile
$env:EXPO_PUBLIC_API_URL = 'http://10.0.2.2:8080'
node scripts\build-aab-local.cjs --profile preview --arch x86_64
$env:IRL_OTA_API_URL = 'http://localhost:8080'               # publish from the host
powershell -File ..\..\scripts\ota-update.ps1 -Environment dev -Message "Emulator proof"
```

Debug builds load JavaScript from Metro and never apply OTAs; test with a release variant.

## 11. Release checklist

- [ ] `npm run typecheck`, `npm run lint`, `npm test`; app smoke-tested on a device in light, dark, English and Hindi.
- [ ] `VERSION_CODE` raised; `minAppVersion` on the server still allows installed versions.
- [ ] `IRL_WEB_HOST`, API URL, AdMob ids, Google client id in the release env file; signing variables set.
- [ ] `build-aab-local.cjs` finished with **ALL GATES PASSED**; `ota-runtimes.json` committed.
- [ ] App Links verified on a device: `adb shell pm get-app-links app.vanishr.android`.
- [ ] Play data safety: AdMob collects the advertising id and device data after consent (UMP); no location is stored.
- [ ] After release: publish a tiny OTA to `preview` or `production-play` and confirm it on the store-installed app.

## Appendix: proof run

Run on 29 Dec 2026 on a Pixel 9 Pro emulator (x86_64), signed preview APK built as in section 10 with a throwaway development
signing key, version 1.0.0 (build 100), runtime `316c7afe3a75c4872a357db2c308dffc634dac1c`, channel `preview`, self-hosted server.

| Step | Result on the device (Settings > About and updates) |
| --- | --- |
| Install the APK | Running **Built-in version**, update ID `eb084b2d-4265-40e2-be0e-ec1886b43378` |
| Publish a JS fix, open, close, open | Running **Downloaded update**, update ID `369240ea-3a7a-4891-80bd-338d7858b70a`, same app version; the fix is visible on Home |
| Change a native setting (extra Android permission), publish | Refused: runtime `49a50b49...` is not in `ota-runtimes.json`, nothing published |
| `ota-rollback.cjs --mode embedded`, open, close, open | Running **Built-in version** again (`eb084b2d...`) |

Not covered: a store-installed (Play) build, the production signing key and production server. Repeat the last checklist item of
section 11 after the first release.
