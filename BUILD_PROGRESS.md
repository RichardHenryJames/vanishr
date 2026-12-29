# IRL Around: build progress

Updated after each phase. "Verified" means demonstrated by a command or test recorded here; anything else is "not verified".

Branch: `irl-around` (not pushed). Docs: [ARCHITECTURE.md](ARCHITECTURE.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), [docs/irl/AZURE.md](docs/irl/AZURE.md) (owner's subscription analysis), [docs/irl/CONTRIBUTING.md](docs/irl/CONTRIBUTING.md) (stream ownership).

## Owner decisions recorded (28 Dec 2026)

1. **Cost:** run on the owner's existing Azure subscription at near-zero extra cost (details in docs/irl/AZURE.md): API and Postgres on the existing Vanishr VM, web on Azure Container Apps (scale to zero), images on the VM disk, no Log Analytics, no new storage accounts.
2. **OTA:** the whole mobile app updates over the air like RefOpen (Expo + `expo-updates` + EAS Update, fingerprint runtime, channels, guarded publish). Store releases only for native changes. See ARCHITECTURE.md 3a.

## Phase 1: audit and planning (done 27 Dec)

* Repository audited; architecture decided; pricing checked; JDK 21 in `.tools/jdk21`.
* Verified: `mvn -pl relay -am -DskipTests package` builds the existing relay; Docker available; Android SDK, emulator and system images present.

## Phase 2 onward: status board (29 Dec 2026)

| Area | State | Verified by |
|---|---|---|
| Schema (V1000-V1005, V1100-V1500, 13 migrations) | done | fresh database migrates on start; test suite |
| Backend (auth, events, venues, places and going, social, communities, plans, messaging, notifications, admin, safety, analytics, SEO, ingestion, self-hosted OTA server) | done | 673 tests (667 passed on the first full run, the 6 failures fixed and re-run green); API smoke check of the apps' endpoints |
| Contract (API.md, `@irl/shared`) | done, every endpoint implemented | contract check script, typecheck |
| Data: 14,349 places (8 metros), 139 licensed photos, 112 curated suggestions | done | import on a fresh database |
| Web app (discovery, social, organiser, admin) | code complete | typecheck, lint, 40 unit tests; not yet run in a browser |
| Mobile app (shell, discovery, social, organiser) | code complete | typecheck, lint; release build and emulator run in progress |
| Deployment (DEPLOYMENT.md, web image and workflow, VM overlay, PostGIS migration) | written | not run |
| Testing: web end to end, mobile on the emulator, VM memory, security review | in progress | OTA proven on the emulator (publish, apply, native-change refusal, rollback): docs/irl/OTA.md appendix |
| Store assets and release builds | not started | |

## Not available / needs the owner

* macOS (no iOS build), a domain, Brevo key, Apple Developer account, Play Console upload, any Azure change (VM image swap, Container Apps) without approval.
