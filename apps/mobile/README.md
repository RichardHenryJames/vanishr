# IRL Around mobile app

Android and iOS app (Expo SDK 59, React Native 0.89, Expo Router, TypeScript). Same Play listing as the legacy app
(`app.vanishr.android`); over-the-air updates for everything that is not native. Runbook: [docs/irl/OTA.md](../../docs/irl/OTA.md).

## Run

```powershell
cd apps\mobile
npm ci
Copy-Item .env.example .env.local     # edit: API URL (emulator http://10.0.2.2:8080, or "mock" for sample data)
npm run typecheck; npm run lint
npm test                              # Jest unit tests
npx expo run:android                  # development build on an emulator or device (the first run takes a while)
npx expo start                        # then open the installed development build
```

The backend runs with `scripts/irl-dev.ps1 -Start` from the repository root. Release builds:
`node scripts/build-aab-local.cjs --profile production-play --env-file <file>` (see the runbook).
`npm run assets:sync` copies `brand/dist` assets.

## Environment

Every variable is documented in [.env.example](.env.example); only that file is committed. The main ones:
`EXPO_PUBLIC_APP_ENV`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_BASE_URL`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `IRL_WEB_HOST`,
`EXPO_PUBLIC_PRIVACY_URL`, `EXPO_PUBLIC_TERMS_URL`, `IRL_UPDATES_PROVIDER` (`self` or `eas`), `IRL_UPDATES_URL`,
`IRL_UPDATES_CERT_PATH`, `EXPO_PUBLIC_ADMOB_*`, `IRL_SIGNING_*`.

## Structure

```
src/app/            Expo Router routes (map below)
src/features/shell  root layout pieces: tab bar, splash, banners, force update, settings parts, design kit
src/features/discovery, src/features/social   Home/Explore/Search/Map/Event/Place; create/plans/communities/profiles/chat
src/api             typed client (@irl/shared) with token priming; React Query client; /v1/meta helpers
src/auth            session (refresh token in the keystore, access token in memory), requireSignIn gate, Google/Apple
src/updates         OTA runtime, force-update rule, bundle note
src/linking         parse.ts (links and push targets -> route); app/+native-intent.ts applies it to incoming links
src/push, src/ads, src/analytics, src/location
src/theme, src/motion, src/ui, src/cards, src/going   design system, motion kit, components
src/i18n            en.ts / hi.ts plus the discovery.* and social.* catalogues
src/state           preferences (language, theme, city, onboarding), city names, small stores
scripts/            build and OTA publish/rollback/verify tooling
plugins/            config plugins (cleartext only in dev builds, share targets, release signing)
```

### Routes

| Route | Screen |
|---|---|
| `/` | redirect: onboarding when needed, else Home |
| `(tabs)`: `home`, `explore`, `create` (opens the quick-action sheet), `activity`, `profile` | five tabs |
| `auth` (modal), `onboarding`, `settings`, `settings/about`, `_design` (non-production only) | shell |
| `search`, `map`, `hangouts`, `event/[city]/[slug]`, `venue/[city]/[slug]` | discovery |
| `create/*`, `plans`, `plan/[id]`, `p/[token]`, `communities`, `community/[city]/[slug]`, `u/[username]`, `o/[slug]`, `inbox/*`, `profile/*`, `organizer/**` | social |

Public web paths (`/:city/events|venues|communities/:slug`, `/p/:token`, `/u/:username`, `/o/:slug`) open the matching screen.

## Conventions

* **Text:** every string lives in `src/i18n` in English and natural Hindi (`const { t, tp } = useT()`); `hi.ts` is type-checked
  against `en.ts`. Use `Text` variants and tokens from `@irl/shared`, never hard-coded colours.
* **Sign-in:** wrap actions with `requireSignIn(reason, action)`; it opens the sign-in modal and resumes the action.
* **City and language:** change `prefs`; the shell keeps the profile in step.
* **Home:** `composeHome` in `@irl/shared` (also used by the web) decides the layout; the pieces are in
  `features/discovery/home`.
* **Filters:** offer categories and place types through `useCityOptions`, so a city never shows a filter that finds
  nothing (creation forms and onboarding offer all).
* **Photos and credits:** cards and rows carry no captions. Detail screens offer the credit behind an "i" (`ui/Credit`), maps
  behind MapLibre's attribution dialog, and About links the web `/credits`. Stand-in (`representative`) photos show only while
  `/v1/meta` has `features.standInPhotos` (`useShownImage`).
* **Overlays:** `Sheet`, `Dialog`, `showToast`; Android back closes the top one. A dialog with a text field renders
  `DialogFrame` inside its own component inside a `Portal` (see `DeleteAccountDialog`).
* **Motion:** `PressableScale`, `Entrance`, `HeroCarousel`, `Rail`, `BurstButton`, `CountTicker`; respect
  `useReducedMotionPref()`.
* **Ads:** `AdSlot` only on feeds and lists, never on chat, sign-in, age, safety, report, going or onboarding screens;
  `onFlowCompleted()` after a finished, non-sensitive flow.
* Touch targets of 44 px or more; layouts work at 360 px width and 200% font size.

## Signing

Release signing comes only from `IRL_SIGNING_KEYSTORE`, `IRL_SIGNING_PASSWORD` and `IRL_SIGNING_ALIAS`. Without them a release
build uses the debug key and says so loudly: testing only.

## Unverified

iOS cannot be built on Windows (its settings are untested). The current screens have not yet run on an emulator; see
[docs/irl/progress/mobile.md](../../docs/irl/progress/mobile.md).
