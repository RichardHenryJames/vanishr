# Mobile discovery progress (`apps/mobile`, branch `irl-around`)

Resume rule: read this file, `git log`, `git status`, then continue at the first unchecked item. Commit after every screen (only own paths).
Order from the owner: code first, emulator later, tests last. Do not run prebuild, Gradle, emulator, Docker, Maven or install packages.

## Checklist

- [x] 1. Strings `discovery.*` (en + hi), shared pieces (city, transitions, filters, sheets)
- [x] 2. Home (`(tabs)/home.tsx`)
- [x] 3. Explore (`(tabs)/explore.tsx`) + filter sheet
- [x] 4. Search (`search.tsx`)
- [x] 5. Map (`map.tsx`)
- [x] 6. Event detail (`event/[city]/[slug].tsx`) incl. share, story card, calendar, comments, report
- [x] 7. Place detail (`venue/[city]/[slug].tsx`) incl. GoingPanel
- [x] 8. Hangouts (`hangouts.tsx`)
- [x] 9. typecheck + lint clean (`npm run typecheck`, `npm run lint` both exit 0), final report
- [x] 10. Backend gaps: collection screen (`collection/[id].tsx`, deep link `/collections/{id}`, share), date and price filters on the map (Explore passes its filters in), "You're going" state on hangout cards

## Notes

- Routes pushed to other streams: `/create/plan?venueId=&eventId=&date=`, `/create/going?venueId=&date=`, `/create/event?editId=`, `/plan/{id}`, `/community/{city}/{slug}`, `/communities`, `/u/{username}`, `/o/{slug}`, `/inbox/{conversationId}` (event chat), `/profile` (my going), `/auth` (via `requireSignIn`).
- Reused from mobile-social: `features/social/kit/{ReportSheet,pickers (PeoplePicker),time}`.
- `create/going` (social) does not refresh `['hangouts']`/`['home']`; the hangouts screen does it when it regains focus.
- For mobile-shell: `app.config.ts` intent filters need `{ pathPrefix: '/collections/' }` for App Links to open collections.

## Not verified (needs the emulator)

Shared-element transitions, MapLibre rendering and clusters, story-card capture and sharing, calendar intent, detail-page parallax and keyboard scrolling, sheets, haptics, 360x640 and Hindi layout, deep links (adb).

## Contract gaps

- No agreed event edit route; "Edit" opens social's `create/event?editId`.
- `venues.bySlug` takes no coordinates, so place detail shows distance only when opened from a list card.
- `venues.list` in the shared client has no `limit`; the map calls `api.request` with `limit=50`.

