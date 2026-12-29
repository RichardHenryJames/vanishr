# IRL Around: build progress

Updated after each phase. "Verified" means demonstrated by a command or test recorded here; anything else is "not verified".

Branch: `irl-around` (not pushed). Docs: [ARCHITECTURE.md](ARCHITECTURE.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), [docs/irl/AZURE.md](docs/irl/AZURE.md) (owner's subscription analysis), [docs/irl/CONTRIBUTING.md](docs/irl/CONTRIBUTING.md) (stream ownership).

## Owner decisions recorded (28 Dec 2026)

1. **Cost:** run on the owner's existing Azure subscription at near-zero extra cost (details in docs/irl/AZURE.md): API and Postgres on the existing Vanishr VM, web on Azure Container Apps (scale to zero), images on the VM disk, no Log Analytics, no new storage accounts.
2. **OTA:** the whole mobile app updates over the air like RefOpen (Expo + `expo-updates`, fingerprint runtime, channels, guarded publish), from our own update server on the same VM (not EAS, so there is nothing extra to pay). Store releases only for native changes. See docs/irl/OTA.md.
3. **Privacy (30 Dec, security review):** "going" and plan activity marked for followers is now visible to **friends** (mutual follows) only, and invitations reach only people who follow you.

## Phase 1: audit and planning (done 27 Dec)

* Repository audited; architecture decided; pricing checked; JDK 21 in `.tools/jdk21`.
* Verified: `mvn -pl relay -am -DskipTests package` builds the existing relay; Docker available; Android SDK, emulator and system images present.

## Phase 2 onward: status board (30 Dec 2026)

| Area | State | Verified by |
|---|---|---|
| Schema (V1000-V1005, V1100-V1601) | done | fresh database migrates on start; test suite |
| Backend (auth, events, venues, places and going, social, communities, plans, messaging, notifications, admin, safety, analytics, SEO, ingestion, self-hosted OTA server) | done | API 681 and relay 132 tests (2 skipped) green; OTA tests need >2 GB free disk or `IRL_OTA_MINFREESPACE=200MB` |
| Photos: every place, event, community and plan shows a picture; visitors add their own | done | 464 reviewed, openly licensed photos (`verify-photos.mjs`); fresh no-demo start: no place without a picture |
| Runs without daily admin work | done | auto-publish, report threshold hiding, `IRL_ADMIN_EMAILS`, ten-year internal certs, nightly DB dump (`start-host.sh`) |
| Data: about 14,200 places (8 metros), 112 curated suggestions | done | import on a fresh database |
| Web app (discovery, social, organiser, admin) | done | typecheck, lint, 43 unit tests, build, 3 browser tests; page audit on a fresh no-demo start |
| Mobile app (shell, discovery, social, organiser) | done; photo and explore changes not yet run on a device | typecheck, lint, 7 unit tests |
| OTA updates | done; production key generated (`.secrets/ota`, **back up `private-key.pem`**), public cert in `apps/mobile/certs` | proven on the emulator earlier |
| Deployment (DEPLOYMENT.md, web image and workflow, VM overlay, PostGIS migration) | written | **not run**: needs the owner's approval |
| Store assets | icon, feature graphic, 5 screenshots in English and Hindi | map and privacy screenshots wait for a real phone and the next build |
| Store release build | not started | needs more free disk (old `.etl` files in %TEMP%) |

## Still to verify on a real phone

* Map labels and cluster counts: the Android emulator drops them (a known MapLibre Native emulator bug); the web map shows them.
* Two late fixes made after the last emulator build (long tab labels, light status icons on community pages): typecheck and lint only.

## Not available / needs the owner

* macOS (no iOS build), a domain, Apple Developer account, approval for the live deploy (database move takes the old chat offline for a few minutes), an admin prompt to delete the old `.etl` files.
