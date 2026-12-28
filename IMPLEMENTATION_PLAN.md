# IRL Around: implementation plan

Companion to [ARCHITECTURE.md](ARCHITECTURE.md) (decisions) and [BUILD_PROGRESS.md](BUILD_PROGRESS.md) (live status).
This file is the **repository audit** (section 1) and the **plan** (sections 2 to 5).

## 1. Audit of the existing repository (2026-12-27)

The repository is **Vanishr / "IRL: Random Chat Nearby"** (`RichardHenryJames/vanishr`, public). It is a security-first
Android chat product, not a web product.

| Area | What exists | Evidence |
|---|---|---|
| Mobile | Native Android, Java, **no XML layouts**: all UI is built in code in `Ui.java` and a 6,048-line `MainActivity.java`. min SDK 28, target 36, AGP 8.13, versionCode 57 / 0.8.0. `applicationId app.vanishr.android`. No iOS. | `android/app/build.gradle` |
| Crypto | `client-core`: libsignal 0.102.3 (sessions, sender keys), Keystore-sealed vault in `noBackupFilesDir/vault.bin`. | `client-core/`, `AndroidVault.java` |
| Backend | Spring Boot 3.5 relay, Java 21, JdbcTemplate (no JPA), Flyway V1..V16, Redis (sessions, rate limit, ephemeral chat, presence), FCM push. Opaque bearer tokens, **every route requires a device-bound principal** except `/health` and a short list of auth routes. CORS disabled, CSP `default-src 'none'`. | `relay/.../SecurityConfig.java:26-43`, `AuthService.java` |
| Data | PostgreSQL 17 (Alpine), tables for accounts, devices, prekeys, groups, blocks, nearby (grid cells) and random chat. **No PostGIS, no events, no venues.** | `relay/src/main/resources/db/migration` |
| Hosting | One Azure VM `Standard_B2pts_v2` (ARM64, 2 vCPU, **1 GiB RAM**), Central India. Docker Compose: relay (384 MB), Postgres (128 MB), Redis (80 MB), Caddy (80 MB). Manual deploy via `scripts/publish-azure.ps1`. | `infra/azure/vm.bicep`, `infra/compose*.yml` |
| Website | Static HTML in `download/` on a **Vercel Hobby** team (`vanishr-download.vercel.app`). | `download/vercel.json` |
| Store | Google Play listing `app.vanishr.android`; 0.8.0 bundle built, **not sent for review** at the time of the audit. Ads (AdMob), approximate location, 18+. | `docs/PLAY-STORE.md` |
| CI | None (`.github/` only holds Copilot instructions). | |
| Tests | JVM tests with Testcontainers (Docker needed), emulator instrumentation tests (`Vanishr_Security_Test` AVD). | `relay/src/test`, `scripts/test-android.ps1` |
| Rules | `.github/copilot-instructions.md` forbids analytics, plaintext logging, cloud changes outside `vanishr-dev-rg`, VM enlargement, and non-static Vercel use without approval. | |

### Reuse, improve, replace

| Keep and reuse | Improve | Replace | Must not break |
|---|---|---|---|
| Relay JVM, Postgres, Redis, Caddy, deploy scripts, TLS, FCM sender, Google ID-token verifier, `RateLimiter`, `ApiException` patterns, Flyway. Manrope font, Lucide icons, English/Hindi string habit. Play listing and signing identity. | Postgres image (needs PostGIS), `SecurityConfig` (add a second filter chain for `/v1/**` with CORS and public reads), docs that describe E2E-only claims. | The consumer product surface: random-chat-first Android UI (`MainActivity`, `RandomScreen`, `NearbyScreen`), the Vanishr/IRL-chat branding, the static marketing site. | Every `/auth`, `/keys`, `/messages`, `/groups`, `/nearby`, `/random` route (older installed apps still call them), Flyway V1..V16, the legacy `android/` project and `client-core/` (kept, buildable, marked legacy). |

### Migration problems found

1. **Same `applicationId`, different app.** An in-place Play update from the native app to a React Native app keeps the signing
   identity, but the Keystore-sealed Signal vault is not readable by the new code. Existing users lose local chats and keys.
   Mitigation: the legacy 0.8.0 build is the last native release; the new app announces the change; the install base of a
   development-stage app is small. Documented in [docs/irl/KNOWN-LIMITATIONS.md](docs/irl/KNOWN-LIMITATIONS.md).
2. **PostGIS on ARM64.** Official `postgis/postgis` images are amd64-only; the VM is ARM64. A custom Debian-based image is required.
3. **1 GiB VM.** No second runtime fits; the new backend must run inside the existing JVM.
4. **Vercel Hobby forbids commercial use** (ads count as commercial). The static download site predates ads; the new web app must not use Hobby.
5. **Flyway numbering.** Legacy continues below V1000; the new platform owns V1000 and up so neither can collide.
6. **Public data vs. the relay's "opaque ciphertext" promise.** Discovery content is public by design; the threat model and privacy policy must say so
   (see [docs/irl/SECURITY-REVIEW.md](docs/irl/SECURITY-REVIEW.md)).
7. **Repo rules written for private chat** (no analytics etc.) are scoped to the legacy relay/app; the platform has its own rules (ARCHITECTURE.md section 9).

## 2. Phases

| # | Phase | Output | Status tracking |
|---|---|---|---|
| 1 | Audit and plan | This file, ARCHITECTURE.md, BUILD_PROGRESS.md | BUILD_PROGRESS.md |
| 2 | Brand and foundation | `brand/`, design tokens (`packages/shared`), schema V1000+, `irl-api` auth/users/cities, web and mobile shells | |
| 3 | Discovery | Home feed, explore, search, map, events, venues (API + web + mobile) | |
| 4 | Social | Profiles, follows, activity, Squad Plans, communities, notifications, messaging, sharing | |
| 5 | Administration | Admin dashboard, moderation, ingestion, organizer verification, analytics | |
| 6 | Polish | Real-device-size screenshots, icons, splash, interaction work | |
| 7 | Production prep | Security review, performance, SEO, tests, Android release build, iOS config, store listings, deployment docs | |

## 3. Work breakdown and ownership

Contract first: [docs/irl/API.md](docs/irl/API.md) and `packages/shared/src/types.ts` fix every endpoint and JSON shape, and the
schema in `irl-api/src/main/resources/db/irl` fixes every table, so backend, web and mobile are built in parallel in separate git worktrees.

| Stream | Directory | Depends on |
|---|---|---|
| Backend foundation | `irl-api/` (auth, users, cities, uploads, security chain, tests) | schema |
| Backend discovery | `irl-api/.../discovery` (events, venues, feed, search, map, ranking, SEO, ingestion) | foundation |
| Backend social and admin | `irl-api/.../social`, `.../admin` (follows, plans, communities, messages, notifications, reports, analytics) | foundation |
| Web | `apps/web` (Next.js: public SSR pages, app, admin) | API contract |
| Mobile | `apps/mobile` (Expo) | API contract |
| Brand | `brand/` | none |
| Infra and docs | `infra/`, `docs/irl/` | decisions |

## 4. Definition of done per stream

* Builds from a clean checkout; lint and type checks clean.
* Automated tests for the behaviour added, run and passing (backend: Testcontainers with PostGIS; web: Playwright; mobile: Jest plus emulator smoke).
* Loading, empty, error and unauthorised states exist and are reachable.
* No dead buttons: every control either works or is absent.
* BUILD_PROGRESS.md updated with what was verified and what was not.

## 5. Not doing, and why

* Production deployment, store submission, domain purchase, developer-account purchase: need the owner's approval and credentials.
* Phone OTP login: India requires DLT-registered SMS templates and per-SMS cost; Google, Apple and email cover sign-in. Revisit after launch.
* End-to-end encryption for the new messaging: not required for P0 and not claimed. The messaging module is isolated so it can be added later.
* Scraping of any event source, Instagram API access beyond sharing, ML recommendations, Elasticsearch, Kafka, Kubernetes, microservices.
