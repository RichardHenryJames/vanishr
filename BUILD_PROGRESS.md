# IRL Around: build progress

Updated after each phase. "Verified" means demonstrated by a command or test recorded here; anything else is "not verified".

Branch: `irl-around` (not pushed). Docs: [ARCHITECTURE.md](ARCHITECTURE.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## Phase 1: audit and planning (2026-12-27)

* Done: repository audited (backend, Android, infra, website, store, rules). Result and migration risks in IMPLEMENTATION_PLAN.md section 1.
* Done: architecture decided (ARCHITECTURE.md). Current pricing checked for Cloudflare R2 and Workers, Vercel Hobby terms, Neon, Brevo/Resend, EAS, OpenFreeMap, OSM tile policy.
* Verified: JDK 21 installed locally in `.tools/jdk21` (gitignored); `mvn -pl relay -am -DskipTests package` builds the existing relay (exit 0).
* Verified: Docker daemon available (Testcontainers can run). Android SDK, emulator and system images present under `%LOCALAPPDATA%\Android\Sdk`.
* Not available: macOS (no iOS build), no production credentials (Brevo, R2, Apple, FCM service account for the new app), no registered domain.

## Decisions that need the owner later (none block development)

1. Domain for the web app and deep links (placeholder `irlaround.app`; not purchased).
2. Web host account (Cloudflare recommended).
3. Brevo and R2 accounts, Apple Developer Program (USD 99 per year) for iOS.
4. Approval before any change to the Azure VM (PostGIS image swap) or Play Console.

## Status board

| Stream | State |
|---|---|
| Docs (audit, architecture, plan) | done |
| Brand | not started |
| Schema V1000+ | not started |
| API contract | not started |
| irl-api foundation | not started |
| irl-api discovery | not started |
| irl-api social and admin | not started |
| Web | not started |
| Mobile | not started |
| Store listings, costs, security review, performance, tests report | not started |
