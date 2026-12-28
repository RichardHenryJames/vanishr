# Web stream progress (`apps/web`)

Owner: web engineer. Updated after every step; read top to bottom to continue if interrupted.

## Status

| Step | State |
|---|---|
| 1 Scaffold (Next 16.5, React 19, TS strict, Tailwind v4, Vitest, Playwright, ESLint) | config files + fonts + i18n config + lib helpers exist; `motion`, `server-only`, `web-vitals` installed (resume 2); no `src/app` yet |
| 2 Design system + cards + `/_design` | not started |
| 3 App shell + routes | not started |
| 4 Auth/session BFF, onboarding, settings | not started |
| 5 Data layer, i18n, city, near-me, analytics | not started |
| 6 SEO, app links, OG, offline | not started |
| 7 Tests, screenshots, Lighthouse | not started |
| 8 Docker proof | not started |
| 9 Docs | not started |

## Log (newest last)

* Resume 2: previous instance left only config + fonts + `src/i18n/{config,translate}.ts` + `src/lib/*` (no app, no tests). Read brief, shared contract, API.md. Installed `motion`, `server-only`, `web-vitals`.
* Written (not yet type-checked or built): i18n dictionaries en+hi (`src/i18n/messages`), tokens-css, globals.css, session BFF routes (`src/app/api/session/*`, `healthz`), server/browser API clients, providers (session, meta/city, query, preferences), analytics, motion kit (`src/components/motion`: PressableScale, Img, PlaceArt, Skeleton/CrossFade, CountTicker, BurstButton, AvatarStack, Rail, HeroCarousel, DateStrip, Sheet, ViewTransition), ui kit (`src/components/ui`), cards (`src/components/cards`: EventCard + hero, HangoutCard, VenueCard, CommunityCard, PlanCard, UserRow, GoingPanel + goingLogic), shell (`src/components/shell`), SignInPanel + social buttons + AuthGate.
* Lead update applied: brand assets synced with `npm run assets:sync` (favicons and manifest icons in `public/`, `public/brand/{logo,venue-art,empty-states,social}`, `src/generated/brand-assets.json`); `Logo`, `PlaceArt` (venue types) and `EmptyState`/`ErrorState` now use them through `ThemedImg` (light and dark `<img>` pair switched by CSS, no flash). Shared tokens `success`/`warning` flow through `cssVariables()` automatically. Hindi: Noto Sans Devanagari is the primary face when `lang=hi` (Manrope for Latin brand names), line heights are `max(token, 1.5 x size)` and tracking is 0 under `:root[lang=hi]` (generated in `tokens-css.ts`).
* Still to write: root layout, pages, mock API, tests, e2e, Docker, README.

## Decisions

* Next.js 16.5.3 (App Router, Turbopack), React 19.3, TypeScript 5.9 strict (eslint-config-next does not accept TS 7 yet), Tailwind CSS v4 mapped to the CSS variables from `@irl/shared` `cssVariables()`.
* Fonts self-hosted from `src/fonts` (Manrope variable woff2, Noto Sans Devanagari variable woff2 as the Hindi face because Manrope has no Devanagari). Both OFL, licences next to the files. No network at build time (deviation from the lead's `next/font/google` suggestion: `next/font/local` ships the same fonts, needs no Google fetch during `docker build`, and Devanagari is not preloaded so English pages never download it).
* Hosting target is Azure Container Apps (see README); `output: 'standalone'`.
* Theme: cookie `irl_theme` (system/light/dark). `system` = no `data-theme` attribute plus a `prefers-color-scheme` media query, so there is no flash and no blocking script.
* Session: refresh token in httpOnly cookie `irl_rt` (Path `/api/session`), short access cookie `irl_at` (httpOnly, read only by the server `getSession()`), hint cookie `irl_s` (non-secret flag so the browser knows to call `/api/session/refresh`). Access token also in browser memory.
* Tailwind theme is mapped to `--irl-*` custom properties generated from `@irl/shared` (`cssVariables`, type, radius, shadow) in `src/lib/tokens-css.ts` and injected by the root layout.

## Gotchas

* `file:../../packages/shared` is a junction; `next.config.ts` sets `turbopack.root` and `outputFileTracingRoot` to the repository root so the linked package is bundled and traced.
