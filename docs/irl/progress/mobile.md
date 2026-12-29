# Mobile stream progress (`apps/mobile`)

Owner: mobile engineer. Updated after every step; read top to bottom to continue if interrupted.

## Resume state (read first)

* Session 7 (mobile shell, 28 Dec ~21:30 PT). Owner's order: write all code first (no prebuild/Gradle/emulator/installs; disk ~7 GB), verify with
  `npm run typecheck` + `npm run lint`. Two other agents work in parallel (`features/discovery`, `features/social` and their routes).
  - SHELL + OTA CODE COMPLETE and committed: root `_layout`, `(tabs)` with the animated tab bar, `index`, `+native-intent` (deep links),
    `auth`, `onboarding`, `settings/index`, `settings/about`, `_design` (+ native checks), force update, OTA banner, offline banner, brand
    splash, error boundary, token priming at cold start, push token rotation, OTA tooling (`scripts/ota-gate.cjs`, `ota-rollback.cjs`,
    `verify-aab.ps1`, repo `scripts/ota-update.ps1`), `docs/irl/OTA.md`, README, `.env.example`.
  - Checked: typecheck (also with generated typed routes) + lint; production `expo export` bundles; no dev fixtures in that bundle.
  - NEXT (test phase, later): emulator run, Jest tests (none yet: parse.ts, updates, i18n parity), Gradle build + `verify-aab.ps1`,
    UX-BAR measurements, OTA proof run (appendix in OTA.md), iOS config check.
  - Before the first store build: generate the OTA signing key and commit `apps/mobile/certs/irl-ota.crt`; set the final `IRL_WEB_HOST`
    (and `IRL_ANDROID_CERT_SHA256` / `IRL_APPLE_TEAM_ID` on web for assetlinks/AASA).
* Session 6 (resume, 28 Dec ~23:15). Session 5 had started the first typecheck/fix pass (last edits 23:03). `src/app` still stubs; no `scripts/ota-*`, no tests,
  no APK. Now: typecheck -> fix -> screens -> tests -> debug build -> emulator -> OTA tooling + proof -> docs -> cleanup.
  - 23:20 typecheck PASSES (68 src files). Lint: 18 errors (React Compiler rules) -> fixing.
  - 23:35 lint + typecheck PASS. Config: fonts now really embedded (expo-font `fonts`), `mock` API url ignored for update URL,
    metro resolves `@irl/shared` under the subst drive. Scripts: `scripts/release-env.cjs` + `scripts/build-aab-local.cjs` written.
    Warm-up build: detached shell `warm`, log `apps/mobile/.irl-local/warm.log` (+ `.irl-local/builds/warm/logs`). Now: screens.
  - OTA stream reports its server READY (`vanishr-wt\ota\docs\irl\progress\ota.md` has exact commands, port 8095).
* Session 5 (resume, 28 Dec ~22:56). Found on disk: session 4 added `src/{ads,features,going,linking,motion,push,updates,util}` and UI/cards files (about 4,000 lines,
  never typechecked), `src/app` is still only `_layout.tsx` + `index.tsx` stubs, no `scripts/ota-*`, no tests, no APK. Gradle wrapper processes from session 4 are gone.
  Now: typecheck what exists -> fix -> screens -> tests -> debug build -> emulator -> OTA tooling + proof -> docs -> cleanup.
* Session 4 (resume, 28 Dec ~22:10). Session 3 left: `src/` has config, api, auth, i18n, theme, ui/*, motion/*, cards/*, going/* (written, NOT typechecked); no screens
  (`src/app` only a stub), no updates/, linking, tests, scripts. Gradle debug build had not finished (no APK). Plan: signing plugin -> prebuild -> debug build in
  background -> screens/runtime -> tests -> OTA tooling -> emulator -> measurements -> OTA proof -> docs -> cleanup. Do NOT `Get-ChildItem -Recurse` a missing path (walks node_modules).
* Session 3 (resume, 28 Dec ~21:30). Found from session 2: config, eas.json, core libs partly written under `src/` (config/env, api client, session, i18n en/hi,
  prefs, storage, theme, Text, motion tokens, haptics, useNearMe, useOffline, analytics), assets synced, android/ prebuilt but the native build unfinished.
* Lead note (applied): FCM + Google sign-in use `google-services.json` at the repo root (gitignored; NEVER open). app.config reads `IRL_GOOGLE_SERVICES_JSON` /
  `IRL_GOOGLE_SERVICES_PLIST` (relative path, e.g. `../../google-services.json`), omitted when unset. `apps/mobile/android` is gitignored (verified).
  Wave 2: Instagram Stories share of event cards: `react-native-view-shot` added to the freeze, Instagram package visibility added (withIrlAndroid + iOS schemes).
* Session 3 steps: config update done, `expo prebuild --clean` done, `assembleDebug` x86_64 running in shell `gradledbg`; writing app code meanwhile.
* Session 2 (resume). Found: `apps/mobile` = Expo SDK 59 template with `src/`, `scripts/`, `assets/` EMPTY (template reset), `app.json`, `tsconfig.json`,
  `package.json` (native-freeze dependencies already installed, no jest/skia/lottie/pager yet), `node_modules` (349 dirs), `package-lock.json`. No app code existed.
* Environment: Node 26.15.1, npm 11, `java` on PATH is 17, `JAVA_HOME` = openjdk-21 (`C:\Users\parimalkumar\.jdks\openjdk-21.0.2`), Android SDK `%LOCALAPPDATA%\Android\Sdk`
  (build-tools 30/35/36/36.1, platforms 33/35/36, NDK 23/27.0/27.1, system images android-31 google_apis, android-36 + 36.1 playstore), many AVDs.
  `brand/dist` does not exist yet (brand stream still working): placeholders are generated locally.

## Status

| Step | State |
|---|---|
| 0 Read briefs, API, shared contract, RefOpen tooling | done |
| 1 package.json, tsconfig, metro, jest, eslint | done; typecheck + lint pass |
| 2 app.config.ts (+ plugins, providers, links, signing), eas.json, ota-runtimes.json | done (runtimes list empty until the first release) |
| 3 Core libs (config, api client, session, i18n, theme, storage) | done |
| 4 Design system + motion kit + `/_design` | done |
| 5 Navigation shell, auth, onboarding, settings, About/OTA, force update | done |
| 6 OTA runtime (`src/updates`) | done; tests in the test phase |
| 7 OTA tooling (ota-gate, ota-rollback, ota-update.ps1, build-aab-local, verify-aab) | done; never run against a real artifact or server publish |
| 8 Native checks (inside `/_design`), ads (UMP, AdSlot) | done; not run on a device |
| 9 Prebuild, Gradle debug build, emulator driving, screenshots | not started (owner: after all code) |
| 10 UX-BAR measurements | not started |
| 11 OTA proof run, fingerprint refusal check | not started |
| 12 Docs (README, OTA.md) | done |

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

* `npm run typecheck` and `npm run lint` pass; typecheck also passes with generated typed routes.
* Production-mode `expo export` bundles (2803 modules); the bundle has no fixtures, mock fetch, design kit or emulator URL.
* Fingerprint computes; `ota-update.ps1` refuses a dirty tree; a store config without `IRL_WEB_HOST` fails on purpose.
* Nothing has run on an emulator or device yet.

## Gotchas

* Runtime (fingerprint) covers `package.json` scripts, `.gitignore`, the evaluated Expo config (so `EXPO_PUBLIC_API_URL` changes it
  through `updates.url`), google-services.json, plugins, icons and fonts.
* `Dialog` text fields: use `DialogFrame` inside a stateful component in a `Portal`, or typing lags.
* Never call `getDevicePushTokenAsync` inside `addPushTokenListener` (it loops).
* `City.nameLocal` is the city's own script, not Hindi: use `cityName()` from `src/state/cities.ts`.
