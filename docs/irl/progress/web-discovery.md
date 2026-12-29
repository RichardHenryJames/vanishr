# Web discovery stream progress (`apps/web`, branch `irl-around`)

Owner: web-discovery. Resume rule: read this, `git log --oneline`, `git status`, continue at the first unchecked item.
Parallel stream `web-social` works in the same tree: commit only discovery paths (`git add <paths>` then `git commit ... -- <paths>`).

## Plan

- [x] 1. Shared discovery helpers: URL filters, city/type copy, MapLibre setup (worker copied to `public/vendor`), i18n `discovery.*`
- [x] 2. Event page (map, attendees, comments, share, .ics, report) + loading
- [x] 3. Place page (art, OSM hours, map, GoingPanel, nearby, noindex from `/v1/seo/venue`)
- [x] 4. Hangouts `/[city]/places`
- [x] 5. Explore + `/search` (filters, date range, price, distance, recent searches, suggestions, tabs)
- [x] 6. `/map` (clusters, preview pager, search this area, list/map switch)
- [x] 7. Home, `/[city]`, `/[city]/events`, `/[city]/events/c/[category]`
- [x] 8. Legal pages (en + hi), footer, settings and sign-in links, sitemap/robots, redirects for API `seeAll`/suggestion paths
- [x] 9. `apps/web/README.md`, unit tests (`features/discovery/discovery.test.ts`), typecheck + lint clean

## Verification (29 Dec)

- `tsc --noEmit` and `npm run lint` clean; `vitest run` passed 40/40 before the last layout fixes.
- One dev-server pass against the mock API (all discovery URLs 200 in en and hi) found and led to fixes for: server pages
  calling functions from `'use client'` modules, and maps collapsing to zero height. The fixes are not re-checked in a browser.
- Not verified: the real API, `next build`, Playwright/screenshots/Lighthouse, map tiles on a phone, legal file reading in
  the standalone image. The lead asked not to start servers again (disk space).

## Facts found (read the backend before changing)

- API `seeAll` paths: `/{city}/events?when|sort|category`, `/{city}/events`, `/{city}/venues`, `/{city}/communities`,
  `/hangouts?city=&sort=&type=a,b`, `/me/going`. Suggestions: `/search?q=`, `/{city}/events?category=`, `/{city}/venues?q=`.
- Share `channel` must be one of `native|copy_link|whatsapp|instagram_story|instagram|x|other` (`web` is rejected).
- `VenueDetail.openingHours` for OSM places is `{ raw, source }`, not weekday keys.
- `GET /v1/seo/venue/{city}/{slug}` returns `{ noIndex }` (same rule as the venue sitemap; used instead of "no events or going").
- Anything a server page calls must live outside `'use client'` modules (see `shared/eventsKey.ts`).
- Unlayered CSS (ours and MapLibre's) beats Tailwind utilities: don't set `position` on a class that callers position.

## Contract gaps (not fixable from the web)

- `/v1/events/map` has no date range or price filter.
- Hangout list items do not say whether the viewer is going, so the quick "I'm going" starts off.
- Curated collections have no detail endpoint, so they are not clickable.
- The shared client lacks `seo venue` and the venue `type`/`limit` parameters (called through `request`).
- Place shares are not counted by the API. The API's Event JSON-LD links `/organizers/{slug}`; the web route is `/o/{slug}`.

## Small changes to shared foundation files

- `components/shell`: GlobalSearch and the TopBar search link go to `/search`.
- `components/settings/SettingsView.tsx` (legal card), `components/auth/SignInPanel.tsx` (agreement note).
- `components/cards/PlaceCards.tsx`: `PlaceCover` takes `credit` (tiny thumbnails use `tooltip`).
- `lib/sitemap.ts` (`cities` and `landing` sitemaps, static paths), `app/robots.ts`, `lib/lib.test.ts`.
- `next.config.ts` (trace legal Markdown), `eslint.config.mjs` and `.gitignore` (`public/vendor`), `package.json`
  (`maplibre-gl`, worker copy and `legal:sync` scripts).
- Removed `components/{detail,explore,home}` views and `lib/explore.ts` (only the replaced pages used them).

## Log

- Start: installed `maplibre-gl` 6.x (only allowed install; it was missing).
