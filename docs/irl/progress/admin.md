# Progress: admin stream (`irl-admin`)

Worktree `C:\Users\parimalkumar\Desktop\Projects\vanishr-wt\admin`. Brief: `docs/irl/briefs/admin.md`. Packages `app.irlaround.api.{admin,safety,analytics,jobs,importer}`.
Commands: `$env:JAVA_HOME='C:\Users\parimalkumar\Desktop\Projects\vanishr\.tools\jdk21'; $env:PATH="$env:JAVA_HOME\bin;$env:PATH"; mvn -q -B -pl irl-api test "-Dtest=Name"`.

## Resume log

* Session 2 (resume after a cancelled instance): merged `irl-around` (clean). Found 21 files from the first instance (reports, sanctions, admin users, events,
  featured, duplicates, V1301 index) that had never been compiled or tested. No tests existed.

## Done (code exists; verified = compiled and a test passes)

| Area | Files | Verified |
|---|---|---|
| Reports + moderation | `safety/*` | not yet |
| Admin users, events, featured, duplicates | `admin/Admin{Users,Events,Featured,Duplicates,EventCards}*`, `Staff`, `Keyset` | not yet |
| Dedupe key | `importer/Dedupe` | not yet |
| V1301 index for `analytics_events(occurred_at)` | `db/irl/V1301__admin_analytics_indexes.sql` | not yet |

## Left (in order)

1. Compile and fix; test base helpers in `src/test/java/app/irlaround/api/admin/AdminTestSupport`.
2. Overview, venues, organizers, communities, cities, collections, audit.
3. Sources and CSV import (`importer/`).
4. Analytics ingest, rollup, summary, organizer analytics; `jobs/` (JobsConfig, retention).
5. Erasure/export contributors, demo seeder (order 70).
6. Tests for everything, 1M-row analytics performance run (EXPLAIN ANALYZE results below).
7. `docs/irl/notes/admin.md` (privacy note, API.md changes), final report.

## Decisions and gotchas

* Moderation actions table has no `dismiss` action, so a dismissed report only updates `reports` and `audit_log`.
* `Accounts` caches role/status for 20 s; every mutation that changes role or status calls `Accounts.invalidate` (also after commit).
* Tests run with `spring.jackson.deserialization.fail-on-unknown-properties=true`: request bodies in tests must match records exactly.
