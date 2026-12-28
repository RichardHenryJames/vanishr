# Progress: discovery stream (branch `irl-discovery`)

Resume rule: read this file, `git log`, `git status`, then continue at the first unchecked item. Commit after every step.

## Done (before the first restart, commit "WIP: work before agent restart")
- [x] `events/`: `Caller`, `Cities`, `EventAccess` (visibility SQL), `EventCardsService` (cards in a fixed number of queries, friendsGoing),
  `EventRules` (validation), `EventService` (create/update/cancel/remove/detail/similar, idempotency, dedupe 409, publish rules),
  `EngagementService` + `EngagementController` (save, attendance, share, comments, invite, attendees, `/v1/me/saved`, `/v1/me/events`),
  `EventNotifier`, `PriceLabels`, `PublicCache` (ETag/public cache), `Windows` (today/tomorrow/weekend in city tz), `Words` (en/hi texts), `EventKeys`.
- [x] `organizers/Memberships`.
- [x] `V1100__discovery.sql` (announcements table, extra indexes, unique source name).

## Session 2 (this file created)
- merged `irl-around` (V1004 places, V1005 metros, Spi.HomeSectionProvider, VenueSummary with venueType/attribution/goingThisWeek).

## Plan / checklist (in order)
- [x] 1. Fix compile: VenueCardsService (venueType, attribution, goingThisWeek)
- [x] 2. Event jobs (EventJobs: completeEnded, sendReminders; compiled, untested)
- [x] 3. Venues API (VenueService/Controller) + organizers API (OrganizerService/Controller): written and compiled, NOT yet tested
- [ ] 4. Events list + map + search/events (keyset/offset, filters)
- [ ] 5. Home feed (`Ranker` + unit tests, `HomeFeedService`, providers merge)
- [ ] 6. Search (`/v1/search`, suggest, history)
- [ ] 7. SEO API
- [ ] 8. Ingestion + curated loader
- [ ] 9. Demo seeders + `DemoLoadGenerator`
- [ ] 10. Erasure/export contributors
- [ ] 11. Tests for everything (integration + unit)
- [ ] 12. Performance proof (5,000 events / 25,000 venues, EXPLAIN) + V11xx migration if needed
- [ ] 13. Notes for lead (`docs/irl/notes/discovery.md`) and final report

## Decisions and gotchas
- Idempotency stores only `Created(id)` for event creation (EventDetail has `@JsonUnwrapped` and cannot be read back); the detail is re-read.
- Organizer analytics (`GET /v1/organizers/{id}/analytics`) belongs to the admin stream's brief, so it is not implemented here.
