# Progress: core stream

Branch `irl-core`, worktree `vanishr-wt\core`. Env: JAVA_HOME `...\vanishr\.tools\jdk21`. Machine is shared and heavily loaded: a Spring test context takes 1-2 minutes to start, so run test classes in one Maven invocation (they share one context and one PostGIS container).

## Status (resumed 28 Dec 2026 after a cancelled instance)

Found at resume: main code for auth, me, catalog, push senders, startup guard and demo users committed as "WIP" (7a92361): no tests, no docs, no relay/infra/scripts. It did not compile (Meta venueTypes).

| # | Item | State |
|---|---|---|
| 1 | Auth (`auth/`) | code reviewed, race fix (strict first identity insert), store-review sign-in (`ReviewAccess`); tests written; full run pending |
| 2 | Me (`users/Me*`) | goingVisibility + `going` pref + export field added; tests written; full run pending |
| 3 | Catalog | venueTypes fixed; tests written; full run pending |
| 4 | Push senders | PushSendersTest passes (12) |
| 5 | Startup guard | IrlStartupGuardTest written incl. review-code rules; rerun pending |
| 6 | Relay hosting | `application-irl.yml`, `IrlHostingTest`, `IrlDisabledTest` written; run pending |
| 7 | PostGIS image/compose/migration/RSS | Dockerfile only |
| 8 | `scripts/irl-dev.ps1` | written; verification running (status, stop, sign-in flow against the dev API OK) |
| 9 | Demo users | 31 people seeded by the dev run over 8 metros |
| 10 | Docs (BACKEND.md, ENVIRONMENT.md) | todo |
| 11 | Tests | see above |

## Decisions and deviations

* Deleted accounts get username `deleted_<8 random>` (underscore): the schema check `^[a-z0-9_.]{3,30}$` forbids `-`. `Usernames.reserved` blocks `deleted_*` / `deleted.*` for real users.
* `GoogleApiTokenVerifier(GoogleIdTokenVerifier)` constructor is public so tests can plug generated keys (real library code is exercised).
* Test support lives in `app.irlaround.api.coretest` (`CoreIntegrationTest` base with `@Import(CoreTestConfig)`: Google/Apple fake key sources, armed erasure contributor).

## Log

- Resume: merged `irl-around` (briefs only). Fixed compile, committed.
- Added goingVisibility, `going` preference key, 32 demo people.
- Wrote all tests; unit tests green.
