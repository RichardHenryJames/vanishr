# Mobile stream progress (`apps/mobile`)

Owner: mobile engineer. Updated after every step; read top to bottom to continue if interrupted.

## Resume state (read first)

* Session 2 (resume). Found: `apps/mobile` = Expo SDK 59 template with `src/`, `scripts/`, `assets/` EMPTY (template reset), `app.json`, `tsconfig.json`,
  `package.json` (native-freeze dependencies already installed, no jest/skia/lottie/pager yet), `node_modules` (349 dirs), `package-lock.json`. No app code existed.
* Environment: Node 26.15.1, npm 11, `java` on PATH is 17, `JAVA_HOME` = openjdk-21 (`C:\Users\parimalkumar\.jdks\openjdk-21.0.2`), Android SDK `%LOCALAPPDATA%\Android\Sdk`
  (build-tools 30/35/36/36.1, platforms 33/35/36, NDK 23/27.0/27.1, system images android-31 google_apis, android-36 + 36.1 playstore), many AVDs.
  `brand/dist` does not exist yet (brand stream still working): placeholders are generated locally.

## Status

| Step | State |
|---|---|
| 0 Read briefs, API, shared contract, RefOpen tooling | done |
| 1 package.json, tsconfig, metro, jest, eslint | done (files written; typecheck/lint not yet run) |
| 2 app.config.ts (+ plugins, providers, links, signing), eas.json, ota-runtimes.json | written; `expo config` evaluated; prebuild android OK (4 min) |
| 2b Native build 1 (preview profile, x86_64, release) with minimal JS | RUNNING in shell `gradle1`, log `apps/mobile/gradle-first.log` |
| 3 Core libs (config, api client, session, i18n, theme, storage) | not started |
| 4 Design system + motion kit + `/_design` | not started |
| 5 Navigation shell, auth, onboarding, settings, About/OTA, force update | not started |
| 6 OTA runtime (`src/updates`) + tests | not started |
| 7 OTA tooling (ota-gate.cjs, ota-update.ps1, build-aab-local, verify-aab) | not started |
| 8 Native smoke screen `/_native`, ads (UMP, AdSlot) | not started |
| 9 Prebuild, Gradle debug build, emulator driving, screenshots | not started |
| 10 UX-BAR measurements | not started |
| 11 OTA proof run (EAS `preview`), fingerprint refusal check | not started |
| 12 Docs (README, OTA.md) | not started |

## Decisions

* EAS project created (free, allowed by brief): `@richardhenryjames/irl-around`, projectId `0689e966-421e-4dcc-a48e-961dbd9233b0` (default of `IRL_EAS_PROJECT_ID` in `app.config.ts`).
  EAS CLI = global `eas-cli 16.28` (`node (npm root -g)\eas-cli\bin\run`); `npx eas-cli` hangs here (slow registry), always use the global one.
* Config is `app.config.ts` only (template `app.json` deleted). Channel is `updates.requestHeaders['expo-channel-name']` from `IRL_UPDATES_CHANNEL`; prebuild emits it into the manifest (verified in generated AndroidManifest).
* Short build path: Windows `LongPathsEnabled=0`, so builds run from `subst I: C:\Users\parimalkumar\Desktop\Projects\vanishr` (`I:\apps\mobile`). `subst` does not survive a reboot.
* JDK 17 for Gradle: `C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot`. Gradle 9.4.1 (wrapper). Disk: only ~26 GB free on C:, delete `android/` and gradle outputs when finished.
* Native libs: Skia chosen over Lottie (one particle/effect engine: confetti, bursts, theme cross-fade snapshot); `react-native-keyboard-controller` and `@react-native-async-storage/async-storage`,
  `expo-image-manipulator` added to the freeze; removed template extras (`@expo/ui`, `expo-symbols`, `expo-glass-effect`, `react-native-web`, `react-dom`). Pager = Reanimated scroll handler + native snapping (no pager-view).
* Permissions: block CAMERA, RECORD_AUDIO, calendar read/write (only the system "insert event" UI is used), external storage, media, background location; keep FINE+COARSE location (runtime, on tap), notifications, vibrate.
  AdMob keeps the AD_ID permission (documented for Play data safety).
* Cleartext: custom plugin `plugins/withIrlAndroid.js` writes a network security config allowing cleartext ONLY to 10.0.2.2/localhost/127.0.0.1 in non-store profiles; store profiles contain nothing.
* Lead update (28 Dec): brand/dist is final (use `npm run assets:sync`); tokens now have `fontFamily.hindi/mobileHindi` (Noto Sans Devanagari, same weights): pick font per active language in `Text`;
  fonts are embedded in the build through the `expo-font` plugin (native contract). Light `success` #1C7C44, `warning` #926119.

## Verified

(nothing yet)

## Gotchas

(none yet)
