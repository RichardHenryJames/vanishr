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
* Resume 3 (28 Dec, evening): typecheck and lint now clean (11 type errors, 17 lint errors fixed). Real bug fixed: `LazyMotion` loaded `domAnimation`, which has no drag, so sheets could not be dragged; now `domMax` (lazy). Root layout, `(app)` home and loading already existed. Next: remaining pages, `/_design` (folder `%5Fdesign`), SEO routes, `src/fixtures` shared by gallery, tests and mock API, then tests, e2e screenshots, Docker, README.

* Resume 5 (28 Dec 22:56): from resume 4 item (1), done on disk: sign-in, onboarding, offline, session/restore, not-found, error pages + en/hi strings. Continuing with explore/create/activity/profile/settings/event/venue.
* Resume 6 (28 Dec 23:15): item (1) complete on disk (explore+search, create, activity, profile, settings, event, venue pages); `typecheck` and `lint` both pass. Now: item (2) SEO/app-link routes.
  * 23:22: item (2) written: `robots.ts`, `manifest.ts`, `sitemap.xml` + `sitemaps/[name]`, `.well-known/{assetlinks.json,apple-app-site-association}` (`lib/app-links.ts`), `/og/events|venues/[city]/[slug]` (`lib/og.tsx`), `public/app-ads.txt`, `.env.example`, `apps/web/.gitignore`. typecheck+lint pass. Running first `next build` (detached, log `apps/web/.scratch/build.log`).
  * Next: (3) `/_design` gallery (folder `%5Fdesign`), (4) mock API (`e2e/mock-api/server.mjs`, imports `src/fixtures`) + Vitest + Playwright + screenshots, (5) Docker, README.
  * 23:30: (3) written: `(app)/%5Fdesign/page.tsx` + `components/design/DesignGallery.tsx`. Next: (4).
  * 23:33: first `next build` passed (all routes incl. `.well-known`); gallery added after it, not yet built. Writing mock API.
* Resume 4 (28 Dec 22:10): typecheck + lint clean at start. Existing: root layout, `(app)` home + loading, session BFF, providers, components (motion, ui, cards, shell, auth incl. OnboardingFlow/RestoreSession), fixtures, sw.js. Working now, in order: (1) pages sign-in/onboarding/offline/session-restore/not-found/error, explore, create, activity, profile, settings, event + venue foundation pages (routes.ts already links them); (2) robots/sitemap/manifest/.well-known/OG/app-ads; (3) `/_design`; (4) mock API + Vitest + Playwright + screenshots; (5) Docker, README, Lighthouse.

## Decisions

* Next.js 16.5.3 (App Router, Turbopack), React 19.3, TypeScript 5.9 strict (eslint-config-next does not accept TS 7 yet), Tailwind CSS v4 mapped to the CSS variables from `@irl/shared` `cssVariables()`.
* Fonts self-hosted from `src/fonts` (Manrope variable woff2, Noto Sans Devanagari variable woff2 as the Hindi face because Manrope has no Devanagari). Both OFL, licences next to the files. No network at build time (deviation from the lead's `next/font/google` suggestion: `next/font/local` ships the same fonts, needs no Google fetch during `docker build`, and Devanagari is not preloaded so English pages never download it).
* Hosting target is Azure Container Apps (see README); `output: 'standalone'`.
* Theme: cookie `irl_theme` (system/light/dark). `system` = no `data-theme` attribute plus a `prefers-color-scheme` media query, so there is no flash and no blocking script.
* Session: refresh token in httpOnly cookie `irl_rt` (Path `/api/session`), short access cookie `irl_at` (httpOnly, read only by the server `getSession()`), hint cookie `irl_s` (non-secret flag so the browser knows to call `/api/session/refresh`). Access token also in browser memory.
* Tailwind theme is mapped to `--irl-*` custom properties generated from `@irl/shared` (`cssVariables`, type, radius, shadow) in `src/lib/tokens-css.ts` and injected by the root layout.

## Gotchas

* `file:../../packages/shared` is a junction; `next.config.ts` sets `turbopack.root` and `outputFileTracingRoot` to the repository root so the linked package is bundled and traced.
