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
- [x] 4. Events list + map + search/events (search/EventQueryService, EventListController): written, compiled, NOT yet tested
- [x] 5. Home feed: feed/Ranker (pure), FeedData, HomeFeedService, FeedController written + compiled; Ranker unit tests and feed tests TODO
- [x] 6. Search (SearchService/Controller: /v1/search, suggest, history) written + compiled, NOT yet tested
- [x] 7. SEO API (seo/SeoService, SeoController) written + compiled, NOT yet tested
- [x] 8. Ingestion (ingest/EventIngestionService, Csv, CuratedSuggestionLoader, CuratedAutoload): written + compiled, NOT yet tested
- [x] 9a. Demo seeders (venues/DemoVenueSeeder order 20, events/DemoEventSeeder order 30, venues/DemoCovers): written + compiled, NOT yet tested; DemoLoadGenerator (test) TODO
- [x] 10. Erasure/export (events/DiscoveryDataContributor): written + compiled, NOT yet tested
- [ ] 11. Tests for everything (integration + unit)
  - done and passing: EventsApiTest, EngagementApiTest, EventJobsTest, VenuesApiTest, OrganizersApiTest, EventListApiTest, HomeFeedApiTest, RankerTest, unit tests
  - todo: search/suggest/history, SEO, ingestion + curated loader, demo seeders, erasure/export
- [ ] 12. Performance proof (5,000 events / 25,000 venues, EXPLAIN) + V11xx migration if needed
- [ ] 13. Notes for lead (`docs/irl/notes/discovery.md`) and final report

## Session 3
- Run everything: `mvn -q -B -pl irl-api test` (JAVA_HOME = vanishr\.tools\jdk21). One Maven invocation for several classes: `-Dtest=A,B`.
- MockMvc percent-encodes the URI itself: pass raw (Hindi) text in test URLs, never URLEncoder output.
- Test cities (sort_order 900) are set to `hidden` after each test so FoundationTest's "8 live cities" holds.
- Home hero shows the single top ranked event when no featured slot is active (API.md wording).

## Decisions and gotchas
- Idempotency stores only `Created(id)` for event creation (EventDetail has `@JsonUnwrapped` and cannot be read back); the detail is re-read.
- Organizer analytics (`GET /v1/organizers/{id}/analytics`) belongs to the admin stream's brief, so it is not implemented here.
