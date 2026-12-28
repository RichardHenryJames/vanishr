# Progress: PLACES stream

Worktree `..\vanishr-wt\places`, branch `irl-places`. Brief: `docs/irl/briefs/places.md`. Flyway range V1400-V1499.

Shell setup for every session (PowerShell):

```
$env:JAVA_HOME='C:\Users\parimalkumar\Desktop\Projects\vanishr\.tools\jdk21'; $env:PATH="$env:JAVA_HOME\bin;$env:PATH"
mvn -q -B -pl irl-api test "-Dtest=Name"
```

## Status

| Step | State |
|---|---|
| 0. Read brief, CONTRIBUTING, API.md, types.ts, foundation; merged `irl-around` | done |
| 1. Going API (service, controller, notifications, purge job) | todo |
| 2. Hangouts API | todo |
| 3. Home sections provider | todo |
| 4. Demo going seeder | todo |
| 5. Erasure/export contributors | todo |
| 6. OSM importer (fetcher, cleaning, upsert, runner, script) | todo |
| 7. Dataset for 8 metros, loaded in dev DB | todo |
| 8. Tests | todo |
| 9. Docs `docs/irl/PLACES.md` | todo |

## Decisions and gotchas

* (none yet)

## Left to do / notes for the lead

* (none yet)
