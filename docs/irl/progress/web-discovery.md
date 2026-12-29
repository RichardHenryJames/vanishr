# Web discovery stream progress (`apps/web`, branch `irl-around`)

Owner: web-discovery. Resume rule: read this, `git log --oneline`, `git status`, continue at the first unchecked item.
Parallel stream `web-social` works in the same tree: commit only discovery paths (`git add <paths>` then `git commit ... -- <paths>`).

## Plan

- [x] 1. Shared discovery helpers: URL filters, city/type copy, MapLibre setup (worker copied to `public/vendor`), i18n `discovery.*`
- [x] 2. Event page (map, attendees, comments, share, .ics, report) + loading
- [x] 3. Place page (art, OSM hours, map, GoingPanel, nearby, noindex from `/v1/seo/venue`)
- [x] 4. Hangouts `/[city]/places`
- [ ] 5. Explore + `/search` (filters, date range, price, distance, recent searches, suggestions, tabs)
- [ ] 6. `/map` (clusters, preview pager, search this area, list/map switch)
- [ ] 7. Home, `/[city]`, `/[city]/events`, `/[city]/events/c/[category]`
- [ ] 8. Legal pages, footer, settings links, sitemap/robots, redirects for API `seeAll`/suggestion paths
- [ ] 9. `apps/web/README.md`, unit tests for pure helpers, final typecheck + lint

## Facts found (read the backend before changing)

- API `seeAll` paths: `/{city}/events?when|sort|category`, `/{city}/events`, `/{city}/venues`, `/{city}/communities`,
  `/hangouts?city=&sort=&type=a,b`, `/me/going`. Suggestions: `/search?q=`, `/{city}/events?category=`, `/{city}/venues?q=`.
- Share `channel` must be one of `native|copy_link|whatsapp|instagram_story|instagram|x|other` (`web` is rejected).
- `VenueDetail.openingHours` for OSM places is `{ raw, source }`, not weekday keys.
- `GET /v1/seo/venue/{city}/{slug}` returns `{ noIndex }` (same rule as the venue sitemap).

## Small changes to shared foundation files

(updated as they happen)

## Log

- Start: installed `maplibre-gl` 6.x (only allowed install; it was missing).
