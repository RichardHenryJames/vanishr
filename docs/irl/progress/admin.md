# Progress: admin stream (`irl-admin`)

Worktree `C:\Users\parimalkumar\Desktop\Projects\vanishr-wt\admin`. Brief: `docs/irl/briefs/admin.md`. Packages `app.irlaround.api.{admin,safety,analytics,jobs,importer}`.
Notes for the lead (privacy table, API.md and types.ts changes, merge notes): `docs/irl/notes/admin.md`.

Commands (PowerShell):

```
$env:JAVA_HOME='C:\Users\parimalkumar\Desktop\Projects\vanishr\.tools\jdk21'; $env:PATH="$env:JAVA_HOME\bin;$env:PATH"
mvn -q -B -pl irl-api test                         # everything (needs Docker: PostGIS Testcontainer)
mvn -q -B -pl irl-api test "-Dtest=ReportsTest"    # one class; several: "-Dtest=AdminUsersTest,AdminEventsTest"
```

## Resume log

* Session 1 (cancelled): wrote reports, sanctions, admin users, events, featured, duplicates, V1301. Never compiled, no tests.
* Session 2 (resume): merged `irl-around`, compiled, then wrote everything else and the tests (see below). Commits on `irl-admin` are small and frequent.

## Done and how it was verified

Every row is verified by the test class named in the last column (results in "Last full run").

| Area | Main files | Verified by |
|---|---|---|
| Report filing, queue, resolve (hide/remove/warn/suspend/dismiss on all 9 target types) | `safety/*` | `ReportsTest` |
| Users: search, suspend/restore, roles, last-admin and self protection | `admin/AdminUsers*`, `safety/Sanctions` | `AdminUsersTest` |
| Events: queue, approve/reject/remove/restore/patch, featured slots, duplicates and merge | `admin/AdminEvents*`, `AdminFeatured`, `AdminDuplicates` | `AdminEventsTest` |
| Overview, audit, venues, organizers (verify publishes waiting events), communities, cities, collections | `admin/Admin{Overview,Audit,Venues,Organizers,Communities,Cities,Collections}`, `AdminContentController` | `AdminContentTest` |
| Authorisation matrix: every admin endpoint, anonymous 401 / user 403 / moderator / admin; role read from the database | `admin/Staff` | `AdminAuthorizationTest` |
| Sources CRUD (permission rule), CSV import | `importer/*` | `AdminSourcesTest`, `CsvImportTest` |
| Analytics ingest (validation, caps, clamping, privacy, rate limit) | `analytics/AnalyticsIngest`, `AnalyticsController` | `AnalyticsIngestTest` |
| Rollups (idempotent, late events, retention window, catch-up) and the summary against fixtures | `analytics/AnalyticsRollups`, `AnalyticsSummaries` | `AnalyticsSummaryTest` |
| Organizer analytics (members only, scoping, rollup days) | `analytics/OrganizerStats` | `OrganizerAnalyticsTest` |
| Jobs: `JobsConfig` (2 threads), `JobRunner`, `JobSchedules`, `RetentionJobs` (chunked purge, expired codes/tokens/keys, anonymised accounts) | `jobs/*` | `JobsTest` |
| Erasure and export contributors | `safety/SafetyData`, `analytics/AnalyticsData` | `JobsTest` |
| Demo seeder (order 70) | `admin/AdminDemoSeeder` | `AdminDemoSeederTest` |
| 1M-row analytics performance | V1301 + V1302 | `AnalyticsPerformanceTest`, numbers below |

## Last full run

(filled in by the final run)

## Decisions and gotchas

* `moderation_actions` has no `dismiss` action, so a dismissed report only updates `reports` and writes `audit_log`.
* `Accounts` caches role/status for 20 s; every role/status change made here calls `Accounts.invalidate` (also after commit). Tests that change a role directly must call `accounts.invalidate`.
* Tests run with `spring.jackson.deserialization.fail-on-unknown-properties=true`; request bodies in tests must match the records exactly. The analytics batch records ignore unknown properties on purpose (a client bug must not break the app).
* The shared Testcontainers database is reused by every test class in the JVM: tests create their own users and, for analytics, their own city, and never assume an empty table.
* Source permission rule is stricter than the database constraint (see notes).
* `analytics_daily` has `city_id` and `platform` in its primary key, so "no city" is the nil UUID and "unknown platform" is `unknown`. Pseudo name `_active` holds distinct active people per day (platform `all`); the overall row (nil city) is also the "this day was rolled up" marker.
* Raw table for the last 7 UTC days, rollups beyond. `analytics_actor_days` (120 days) gives MAU and retention without scanning raw rows; `analytics_entity_days` (400 days) gives top events and organizer statistics.
* `NotificationsMaintenance` is called by name (social module); counts 0 until it is merged.
* CSV rows are saved in savepoints inside one transaction; a dry run rolls the whole transaction back.

## Left

Nothing from the brief once the last full run is green. See the notes file for what the lead must apply to API.md, types.ts and ENVIRONMENT.md.
