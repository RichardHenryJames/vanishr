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
- [ ] 8. Hangouts (`hangouts.tsx`)
- [ ] 9. typecheck + lint clean, final report

## Notes

- Routes pushed to other streams: `/create/plan?venueId=&eventId=&date=`, `/create/going?venueId=&date=`, `/create/event?editId=`, `/plan/{id}`, `/community/{city}/{slug}`, `/u/{username}`, `/o/{slug}`, `/inbox/{conversationId}` (event chat), `/auth` (via `requireSignIn`).
- Reused from mobile-social: `features/social/kit/{ReportSheet,pickers (PeoplePicker),time}`.
