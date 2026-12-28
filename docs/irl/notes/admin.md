# Admin stream notes for the lead (admin, safety, analytics, jobs, importer)

Everything here is either something to copy into a file the admin stream does not own (API.md, types.ts, ENVIRONMENT.md, the privacy
policy) or something to know when merging `irl-admin` into `irl-around`.

## 1. For the privacy policy (legitimate interest and retention)

| Data | What is kept | When it goes |
|---|---|---|
| Reports a person filed | reporter id, target, reason, details, status | Open, reviewing and dismissed reports are deleted when the account is deleted (`SafetyData.erase`). **Reports that led to action keep the reporter id** (legitimate interest: they are part of the safety record of the person who was reported; the account row they point to has already been anonymised, so only an opaque id remains). |
| Reports about a person, moderation actions against them | target id, action, time, staff note | Kept. Staff notes are internal and are **not** in the data export (only the action and the date are). |
| Audit log | staff actor id, action, target, small metadata | Kept (accountability of staff). Staff ids stay even when a staff account is anonymised. |
| Raw analytics events | random per-install `anon_id`, `user_id` when signed in, city, event name, optional entity, up to 8 short properties, **no IP address, no user agent, no device identifier, no coordinates** | Raw rows are deleted after `irl.analytics-retention-days` (default 60). Deleting an account sets `user_id` to null on its events and removes its rows from `analytics_actor_days`. |
| Analytics rollups | daily counts per name, city and platform; one row per person per day (`analytics_actor_days`, 120 days); per entity per day (`analytics_entity_days`, 400 days) | Pruned by the nightly job as listed. |
| Anonymised accounts | the empty "Deleted user" row | Hard-deleted 30 days after anonymisation by the nightly job, **except** while the row still anchors something the database would delete with it: an organizer it owns, a comment, community post or plan kept as anonymous content, or a report that was acted on. Those shells hold no personal data. |

## 2. Changes API.md should take

* **Overview** `GET /v1/admin/overview` returns `{ generatedAt, counts: { users, activeUsers, suspendedUsers, eventsPublished, upcomingEvents, venues, communities, organizers, verifiedOrganizers, citiesLive, sourcesEnabled }, queues: { eventsPending, reportsOpen, organizerRequests, venuesPending, communitiesPending } }` (not in types.ts yet, see section 4).
* **Extra admin endpoints** that exist: `PATCH /v1/admin/venues/{id}` (`{ name?, venueType? }`), `PATCH /v1/admin/featured/{id}`, `GET /v1/admin/collections/{id}`, `PATCH` and `DELETE /v1/admin/collections/{id}`, `GET /v1/admin/sources/{id}`, `GET /v1/admin/sources/{id}/runs`, `DELETE /v1/admin/sources/{id}` (409 when it has events), `GET /v1/admin/cities` is paginated with a bounded offset cursor (a few hundred cities at most). `POST /v1/admin/reports/{id}/resolve` takes `{ action, note }`: for `warn` the note is the message the person receives (required), otherwise it is internal. `GET /v1/admin/audit` accepts `action` (exact or a prefix ending in a dot, for example `user.`), `actor` and `targetType`, and returns `Page<AuditEntry>`.
* **Sources:** a source whose `permissionStatus` is not `permitted` can never be switched on through the API, whatever its kind (409). The database constraint only insists for `partner_api` and `public_feed`; the API is stricter on purpose. Permission cannot be withdrawn from a source that is on in the same request that leaves it on.
* **CSV import:** row numbers count the header as row 1 (first data row is 2). `errors` also carries non-fatal warnings whose message starts with `Warning:` (an organiser name that is not on the platform: the event is imported without one); only rows that could not be imported count in `skipped`. `starts_at` is `2026-12-31 18:30` or `2026-12-31T18:30` (city time zone), an offset date time, or a plain date. Unknown or repeated header columns are refused (400) so a typo can never silently drop data; `title`, `category`, `starts_at` are required columns. Too many rows or bytes: 413 `too_large`. Only admins may import past events. Unknown venue plus `lat`/`lng` creates a `pending_review` place (`source = 'admin'`). `dryRun=true` runs the same code and rolls back, so its counts are the real ones; it writes no `event_source_runs` row and no audit entry.
* **Analytics:** `POST /v1/analytics/events` keeps the first 50 events of a batch and ignores the rest; the only errors are invalid JSON (400), an invalid bearer token (401, from the security filter) and the rate limit (429, 30 batches a minute per client). Days in the summary, the rollups and organizer statistics are **UTC days**. The last 7 days (today included) come from the raw table, older days from the rollups, so they are as fresh as the nightly job (02:10 UTC). "Active" means a distinct person: the user id when signed in, else the install's anon id (a person who signs in part-way through a day can count twice that day). `range` is `[from 00:00 UTC, to + 1 day 00:00 UTC)`; `to` after today is clamped to today, at most 366 days per request. `retention` lists the last 8 weekly registration cohorts of the range.
* **Organizer analytics:** `GET /v1/organizers/{id}/analytics?days=30` (1 to 365) is for members of that organizer only (403 for everybody else, including moderators; 404 for an unknown organizer). `totals` and each event carry `impressions, views, saves, interested, going, shares` from client analytics events, up to 50 events, newest start first.
* **Reports:** `POST /v1/reports` also honours `Idempotency-Key` (a repeat returns the same 204). 404 covers every target the reporter may not see, including a blocked reporter and non-members of private things.
* **Jobs section:** property is `irl.analytics-retention-days` (in `IrlProperties`), not `irl.analytics.raw-retention-days`. Hourly job: expired email codes, fully expired refresh-token families, idempotency keys older than 24 h, old notifications (when the social module is present). Nightly 02:10 UTC: rollup (last 3 days again plus any day never rolled up), raw retention in chunks of 10,000, rollup pruning, hard delete of old anonymised accounts. `irl.jobs.enabled=false` switches the schedule off on an instance (default on; every job is idempotent and claims rows with SKIP LOCKED).

## 3. Merging

* **Migrations:** `V1301__admin_analytics_indexes.sql` (index on `analytics_events(occurred_at)`), `V1302__admin_analytics_rollups.sql` (`analytics_actor_days`, `analytics_entity_days`). No existing migration was edited.
* **EventWriter:** the CSV importer writes through `importer.EventWriter`. `JdbcEventWriter` is the default bean. To use discovery's ingestion service, provide an adapter bean implementing `EventWriter` and mark it `@Primary`; nothing else changes (the importer already computes the dedupe key, the publish decision and the category, venue and organizer ids).
* **NotificationsMaintenance** belongs to the social stream and is not on this branch's classpath, so `RetentionJobs.purgeExpired()` calls `app.irlaround.api.notifications.NotificationsMaintenance#purge()` by name through the application context and counts 0 when the bean is absent. Once merged it simply starts counting.
* **Scheduler pool:** `JobsConfig` defines a `ThreadPoolTaskSchedulerCustomizer` (2 threads, prefix `irl-jobs-`, error handler that logs the exception class only). It relies on Spring Boot creating the `taskScheduler` bean; if another stream defines its own scheduler bean, move the pool size there.
* **Spi:** `AdminDemoSeeder` (order 70), `SafetyData` and `AnalyticsData` (`ErasureContributor` and `ExportContributor`). The export sections are named `safety` and `analytics`.
* **Event cards:** `AdminEventCards` uses `ObjectProvider<Spi.EventCards>` first and falls back to a small SQL projection (discovery hides drafts and removed events from ordinary viewers; staff must see them), so the admin endpoints work with or without discovery.
* **Notifications types** used by the admin stream (all already allowed by the check constraint): `event_approved`, `event_rejected`, `organizer_verified`, `organizer_rejected`, `community_update` (community approved), `plan_cancelled`, `moderation` (warning, content removed, report acted on). Texts live in `safety/Notices.java` in English and Hindi.
* **Security:** every `/v1/admin/**` call goes through `admin.Staff`, which reads the role from the database through `Accounts` (20 s cache, invalidated on every role or status change made here). Anonymous 401, user 403.

## 4. Proposed additions to `packages/shared`

```ts
export interface AdminOverview {
  generatedAt: IsoTime;
  counts: { users: number; activeUsers: number; suspendedUsers: number; eventsPublished: number; upcomingEvents: number; venues: number;
            communities: number; organizers: number; verifiedOrganizers: number; citiesLive: number; sourcesEnabled: number };
  queues: { eventsPending: number; reportsOpen: number; organizerRequests: number; venuesPending: number; communitiesPending: number };
}
export interface AdminVenueRow { id: Uuid; slug: string; citySlug: string; name: string; venueType: string; source: 'user'|'admin'|'osm'|'curated'|'demo';
  status: 'active'|'pending_review'|'hidden'; locality: string | null; address: string | null; createdBy: UserSummary | null; createdAt: IsoTime; reportCount: number }
export interface AdminCommunityRow { id: Uuid; slug: string; citySlug: string; name: string; status: 'active'|'pending_review'|'hidden'|'removed';
  visibility: 'public'|'private'; memberCount: number; owner: UserSummary | null; createdAt: IsoTime; reportCount: number }
export interface AdminCollection { id: Uuid; cityId: Uuid; citySlug: string; slug: string; title: string; subtitle: string | null; coverImageId: Uuid | null;
  position: number; status: 'draft'|'published'; items: { type: 'event'|'venue'|'community'; id: Uuid; title: string | null }[]; createdAt: IsoTime }
export interface SourceRun { id: Uuid; startedAt: IsoTime; finishedAt: IsoTime | null; created: number; updated: number; skipped: number; duplicates: number; errors: number; note: string | null }
```

`AuditEntry` (already in `Dtos.java`) needs `{ id: number; actor: UserSummary | null; action: string; targetType: string | null; targetId: string | null; createdAt: IsoTime; meta: Record<string, unknown> }` in types.ts if it is not there yet.
