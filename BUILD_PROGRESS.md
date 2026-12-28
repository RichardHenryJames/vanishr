# IRL Around: build progress

Updated after each phase. "Verified" means demonstrated by a command or test recorded here; anything else is "not verified".

Branch: `irl-around` (not pushed). Docs: [ARCHITECTURE.md](ARCHITECTURE.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), [docs/irl/AZURE.md](docs/irl/AZURE.md) (owner's subscription analysis), [docs/irl/CONTRIBUTING.md](docs/irl/CONTRIBUTING.md) (stream ownership).

## Owner decisions recorded (28 Dec 2026)

1. **Cost:** run on the owner's existing Azure subscription at near-zero extra cost (details in docs/irl/AZURE.md): API and Postgres on the existing Vanishr VM, web on Azure Container Apps (scale to zero), images on the VM disk, no Log Analytics, no new storage accounts.
2. **OTA:** the whole mobile app updates over the air like RefOpen (Expo + `expo-updates` + EAS Update, fingerprint runtime, channels, guarded publish). Store releases only for native changes. See ARCHITECTURE.md 3a.

## Phase 1: audit and planning (done 27 Dec)

* Repository audited; architecture decided; pricing checked; JDK 21 in `.tools/jdk21`.
* Verified: `mvn -pl relay -am -DskipTests package` builds the existing relay; Docker available; Android SDK, emulator and system images present.

## Phase 2 onward: status board (28 Dec 2026)

| Stream | State | Where |
|---|---|---|
| Docs: audit, architecture, plan, OTA rules, Azure/cost analysis | done | root and docs/irl |
| Schema V1000-V1003 (53 tables, PostGIS 17.5) | done, verified on a container | irl-api/src/main/resources/db/irl |
| API contract (docs/irl/API.md, packages/shared types, client, tokens) | done, 6 tests | packages/shared |
| Backend foundation (security chain, errors, paging, rate limits, images, notifications, SPI, test base) | done, 6 integration tests pass | irl-api |
| Backend core (auth, me, meta, push senders, production guard, relay hosting, PostGIS image, dev runtime) | in progress | worktree irl-core |
| Backend discovery (events, venues, organizers, feed, search, map, SEO API) | in progress | worktree irl-discovery |
| Backend social (follows, profiles, communities, plans, messaging, notifications API) | in progress | worktree irl-social |
| Backend admin (reports, moderation, admin API, analytics, imports, jobs) | in progress | worktree irl-admin |
| Brand identity and assets | in progress | brand/ |
| Content (licensed photos, curated Bengaluru suggestions) | in progress | data/ |
| Web foundation (design system, shell, auth BFF, SEO scaffolding, container image) | in progress | apps/web |
| Mobile foundation (design system, navigation, auth, OTA runtime and tooling, emulator proof) | in progress | apps/mobile |
| Wave 2: web pages and mobile screens (home, explore, search, map, event, venue, community, plan, profile, create, activity, messages, organizer, admin) | not started | |
| Wave 3: integration, end-to-end tests, screenshots from real screens, performance, security review, store listings, release builds, deployment docs | not started | |

## Not available / needs the owner

* macOS (no iOS build), a domain, Brevo key, Apple Developer account, Play Console upload, any Azure change (VM image swap, Container Apps) without approval.
