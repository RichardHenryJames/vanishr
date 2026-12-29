# Progress: PLACES stream

Worktree `..\vanishr-wt\places`, branch `irl-places`. Brief: `docs/irl/briefs/places.md`. Flyway range V1400-V1499.

Shell setup for every session (PowerShell):

```
$env:JAVA_HOME='C:\Users\parimalkumar\Desktop\Projects\vanishr\.tools\jdk21'; $env:PATH="$env:JAVA_HOME\bin;$env:PATH"
mvn -q -B -pl irl-api test "-Dtest=Name"
```

Dev database used for the dataset load: Docker container `irl-places-pg` (postgis/postgis:17-3.5-alpine) on host port **55433**
(user irl, password irl-dev, db irl). Start it again with `docker start irl-places-pg`. Load datasets:
`$env:IRL_DATABASE_URL='jdbc:postgresql://localhost:55433/irl'; $env:IRL_DATABASE_USER='irl'; $env:IRL_DATABASE_PASSWORD='irl-dev'; $env:IRL_JWT_SECRET='dev-secret-dev-secret-dev-secret-dev-secret'; mvn -q -B -pl irl-api spring-boot:run "-Dspring-boot.run.arguments=--irl.places.import=all --irl.places.exit=true --irl.places.data-dir=<abs path to data\places>"`.

## Status

| Step | State |
|---|---|
| 0. Read brief, CONTRIBUTING, API.md, types.ts, foundation; merged `irl-around` | done |
| 1. Fetcher `scripts/import-places-fetch.mjs` (Overpass, cache, backoff, whitelist of tags) | done, all 8 metros fetched (counts below) |
| 2. Importer (`places/osm/`): cleaning, mapping, dedupe, caps, popularity, idempotent upsert, hidden-after-two-misses, runner | done, compiled, loaded 14,349 places into the dev DB |
| 3. Going API (`GoingService`, `GoingNotifier`, `PlacesController`, purge job) | done, tested |
| 4. Hangouts (`HangoutsService`) | done, tested |
| 5. Home sections (`PlacesHomeSections`) | done, tested |
| 6. Demo seeder (`GoingDemoSeeder`, order 65), erasure/export (`PlacesData`) | done, tested |
| 7. Public routes chain (`PlacesPublicRoutes`) | done (needed because IrlSecurity PUBLIC_GET lacks the two paths) |
| 8. Tests | done: 91 places tests pass (`mvn -q -B -pl irl-api test "-Dtest=app.irlaround.api.places.**.*Test"`, 2026-12-28) |
| 9. Docs `docs/irl/PLACES.md`, notes for the lead, `scripts/import-places.ps1` | script committed; 91/91 re-run green (2026-12-28 23:19); docs in progress |
| 10. EXPLAIN findings, perf numbers, final report | todo |

## Dataset (fetched 2026-12-28, committed in `data/places/*.jsonl.gz`, 1.2 MB in total)

| city | OSM objects fetched | places imported (after clean, dedupe, caps) |
|---|---|---|
| blr | 9,959 | 2,487 |
| bom | 4,558 | 2,224 |
| del | 6,867 | 2,325 |
| hyd | 3,408 | 1,982 |
| pnq | 3,353 | 1,751 |
| maa | 2,435 | 1,716 |
| ccu | 1,884 | 1,173 |
| amd | 747 | 691 |

Overpass: 96 queries (12 per city), 104 HTTP calls (8 retries after HTTP 429, one per city), 0 tile splits.

## Decisions and gotchas

* The fetcher is Node (`scripts/import-places-fetch.mjs`); it writes only a whitelist of OSM tags (phone/email never leave it) as one OSM object per line,
  uncapped. All rules (cleaning, mapping, dedupe, caps, popularity) are in Java (`places/osm`) so they are tested against a recorded response.
* `IrlSecurity.PUBLIC_GET` has no `/v1/hangouts` and `/v1/venues/*/going` (the `*` matches one segment). `PlacesPublicRoutes` is a higher-priority security chain for exactly
  those two GET routes (same token, header, CORS and rate-limit rules). The lead can add the two paths to `PUBLIC_GET` and delete that class.
* Admin-edit protection: `venues.import_hash` (V1400) is a hash of the content as the importer wrote it; a different hash means a person edited the row, so only
  popularity and timestamps are refreshed. `import_hidden` separates "hidden by the importer" (comes back if OSM lists it again) from "hidden by an admin" (never touched).
* Limits interpreted from the brief: max 10 entries per user per date, max 30 distinct future dates with entries (API.md says "30 per rolling 30 days"; the brief wording was followed).
* `count` in VenueGoing / `going.count` counts every visibility and every active user; identities follow `GoingSql`.
* Scratch cities in tests use status `coming_soon` so `FoundationTest` (8 live cities) keeps passing.
* Maven compile takes ~2 minutes on this machine; do not run two Maven commands at the same time in this worktree.

## Left to do / notes for the lead

* (see docs/irl/notes/places.md once written)
