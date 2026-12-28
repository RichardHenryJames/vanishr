# IRL Around: architecture

Status: decisions made 2026-12-27. The older relay design is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and stays valid for the legacy chat.
Audit and plan: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). Live status: [BUILD_PROGRESS.md](BUILD_PROGRESS.md).

## 1. Shape of the system

```
 iOS / Android (Expo, apps/mobile) ──┐
 Browser (Next.js SSR, apps/web)  ───┼──HTTPS /v1──►  Caddy ► relay JVM (Spring Boot)
 Admin (apps/web /admin)  ───────────┘                       ├─ legacy chat modules (unchanged, /auth /keys /messages ...)
                                                             └─ irl-api module  (/v1/**)  ──► PostgreSQL 17 + PostGIS (schema irl)
 Cloudflare R2 (images) ◄── API writes variants        MapLibre + OpenFreeMap tiles (client side, no API key)
 FCM (push) ◄── API sends           Brevo (email OTP) ◄── API sends
```

A **modular monolith**: one deployable JVM, one database, strong package boundaries.

## 2. Decisions and why

| Topic | Decision | Reason | Rejected |
|---|---|---|---|
| Backend | New Maven module `irl-api` (package `app.irlaround.api`) hosted by the existing relay application, activated by Spring profile `irl` | The production VM has 1 GiB RAM and already runs relay, Postgres, Redis and Caddy; no second runtime fits. Reuses TLS, deploy, FCM, Google verifier, Flyway | Separate Node service (needs a bigger VM), Supabase-only (rewrites auth and rules) |
| Isolation | Own filter chain `@Order(1)` matching `/v1/**`, own schema `irl`, own Flyway location `db/irl`, versions from **V1000** | Legacy device-bound auth and CSP stay untouched; no migration collisions | Editing `SecurityConfig` rules in place |
| Database | PostgreSQL 17 with **PostGIS** (`geography(Point,4326)`, GiST), `pg_trgm`, `citext`, full-text `tsvector` | Spatial index requirement; search without Elasticsearch | Distance maths in memory; Elasticsearch |
| Postgres image | Custom image from `postgres:17` (Debian) plus PGDG `postgresql-17-postgis-3` for ARM64 | Official PostGIS images are amd64-only | Third-party multi-arch images (supply chain) |
| Auth | Spring Security resource server, HS256 JWT access token (15 min), opaque rotating refresh tokens stored hashed in Postgres. Sign-in: Google ID token, Apple identity token, email one-time code. Browsing needs no account | Works for web and mobile; durable refresh; no second paid auth service | Firebase Auth / Auth0 (cost, lock-in). Phone OTP (India DLT and SMS cost) |
| Authorisation | Application-level checks in services; a dedicated least-privilege DB role for the API. RLS not used because no client talks to the database directly | RLS protects direct-to-DB clients (Supabase style); here the API is the only client | Half-implemented RLS |
| Web | **Next.js** (App Router, TypeScript) in `apps/web`: SSR and ISR for public pages, client app for signed-in screens, `/admin` | One codebase for SEO pages, desktop product and admin | Separate Vite SPA plus templated HTML |
| Web hosting | Builds as a standalone Node server (verified locally). Recommended host: Cloudflare Workers (OpenNext), about USD 5 per month. Vercel Hobby is not allowed (commercial use and ads) | Cost, see docs/irl/COSTS.md | Vercel Hobby, Vercel Pro (USD 20 per seat) unless simplicity is preferred |
| Mobile | **Expo (React Native)**, Expo Router, TypeScript, `apps/mobile`, same `applicationId app.vanishr.android`. **OTA-first**: `expo-updates` with `runtimeVersion: { policy: 'fingerprint' }` and EAS Update on the owner's existing Expo account (`richardhenryjames`, the same one RefOpen publishes from). Channels `production-play` (Play bundle), `production` (direct APK), `preview`, `development`. See section 3a | One codebase for Android and iOS, shares types and client with web, native modules for push, location, haptics, share, deep links, maps. Every JS, UI, logic and asset change reaches installed apps over the air with no store release or reinstall, exactly as RefOpen does today. Keeps the existing Play listing (a new listing on a personal account needs 12 testers for 14 days before production) | Extending the 6,000-line programmatic-View Java app (no iOS, no OTA, slow to make visually rich); Capacitor WebView (weak native feel, store rejection risk); self-hosted update server now (extra service to run; documented as the exit if EAS limits bite) |
| Legacy Android | Kept untouched in `android/` as the last native release, still buildable | Preserves old clients and history | Deleting it |
| Maps | MapLibre GL (web and `@maplibre/maplibre-react-native`) with OpenFreeMap vector tiles (no key, commercial use allowed, attribution required). OSM public tile servers are not used | OSM tile policy forbids app-scale use | Google Maps, Mapbox (per-load billing) |
| Images | Client resizes, API validates (magic bytes, size, pixel limits), re-encodes three JPEG variants, stores in object storage (Cloudflare R2: 10 GB free, free egress) behind a CDN domain. Local dev uses the filesystem | Cheap, bounded memory, safe | Presigned direct upload (no validation or thumbnails) |
| Search | Postgres `tsvector` (simple config, works for English and Hindi) plus `pg_trgm` for suggestions | Enough for 100k events | Elasticsearch |
| Feed ranking | Rule-based SQL candidate set (bounded) scored in Java; the response carries `reasons[]` | Explainable, no per-request AI cost | ML ranking |
| Realtime | None. Messages and notifications are polled by cursor and announced by push | No always-on connections, cheap | WebSocket fan-out |
| Jobs | Spring `@Scheduled` plus Postgres `FOR UPDATE SKIP LOCKED` (reminders, expiry, rollups) | One instance today; correct if scaled to more | Queue brokers |
| Analytics | First-party `analytics_events` table, anonymous install id, no third-party SDK, no IP stored, 60-day raw retention (daily roll-ups kept) | Privacy and cost | Third-party analytics SDKs |
| Email | Brevo HTTP API (300 per day free) behind a `MailSender` interface; console sender for dev | Cheapest working option | Resend free (100 per day) |
| Push | FCM HTTP v1 through the existing `GenericNotifier` credentials; Expo gives the native FCM/APNs token | Free | Expo push relay (extra hop) |

## 3. Repository layout

```
relay/                     existing Spring Boot app (hosts irl-api)
irl-api/                   NEW platform backend library (this product)
client-core/  android/     legacy native chat (kept)
apps/web/                  NEW Next.js: public site, app, admin
apps/mobile/               NEW Expo app
packages/shared/           NEW TypeScript: API types, API client, design tokens
brand/                     NEW logo, icons, splash, generation script
docs/irl/                  NEW platform docs (API, costs, security, store listings ...)
infra/postgres-postgis/    NEW PostGIS image for production
```

## 3a. Over-the-air updates (the owner's rule: users must not reinstall to get a new version)

Every platform of the product updates without a store release for the vast majority of changes:

| Surface | How it updates | Needs a new store build? |
|---|---|---|
| Web (Next.js) | Deploy the container image; instant for everyone | No |
| Backend API | Deploy the relay jar to the VM; `/v1` is versioned, old apps keep working | No |
| Server-driven content | Home sections, ranking, categories, feature flags and `minAppVersion` come from `/v1/meta` and `/v1/cities/{slug}/home` | No |
| Mobile JS, UI, navigation, strings, images, logic | **EAS Update (OTA)** through `expo-updates`, same as RefOpen | **No** |
| Mobile native code: a new or upgraded native module, SDK upgrade, permissions, app icon/splash, `app.config` plugins | Play or App Store release | Yes (rare, planned) |

How it works and the rules that keep it safe (modelled on RefOpen's `ota-update.ps1`, `ota-gate.cjs` and its android-release runbook):

* **Runtime version is the native fingerprint** (`runtimeVersion: { policy: "fingerprint" }`). An OTA only reaches binaries whose native layer is identical to the one it was built against, so JS can never run on a native layer it does not match. Any change to a native dependency, plugin or permission changes the fingerprint and therefore needs a new binary; `scripts/ota-gate.cjs fingerprint` must be run before every publish, and a publish to a runtime no shipped build has is refused.
* **Channels** are embedded in each build: `production-play` (Play bundle), `production` (direct APK), `preview` (internal), `development`. An OTA is published to one channel at a time.
* **Check, download, apply:** `fallbackToCacheTimeout: 0` (the app starts at once from the cached or embedded bundle); the app checks on launch and when it returns to the foreground (at most every 30 minutes), downloads in the background, and shows an unobtrusive "Update ready, restart" banner. Otherwise it applies on the next cold start. expo-updates falls back to the embedded bundle if a new bundle fails to launch.
* **Native freeze discipline:** the first store build ships every native module the roadmap needs (maps, location, notifications, image picker, calendar, share, haptics, secure store, Google and Apple sign-in, localisation), so future features are OTA-only.
* **Force-update escape hatch:** `/v1/meta.minAppVersion` compared with the version of the installed binary (read with `expo-application`, never from `expoConfig`, which an OTA changes) shows a blocking "Update required" screen that opens the store only when an OTA cannot fix a problem.
* **Gate every OTA on a real native launch:** export the bundle, run it on the Android emulator against the real native build, and check the first screens before publishing (RefOpen published six OTAs that rendered a blank page on Android while every unit test was green; the gate exists because of that).
* **Safety rules:** publish only from a clean tree on the release branch after tests pass; read the publish back from the Expo endpoint; keep the previous update ID so `eas update:republish` can roll back in one command; production publishes need an explicit confirmation.
* **Cost:** EAS Update's free plan covers 1,000 monthly active updated users **for the whole Expo account, shared with RefOpen**. Above that the Starter plan is USD 19 per month. Watch the figure in the Expo dashboard. The exit is a self-hosted update server speaking the open Expo Updates protocol (a few hundred lines, hosted for about nothing); because the update URL is baked into the binary, switching needs one store release, so decide before the install base is large.

Full runbook: [docs/irl/OTA.md](docs/irl/OTA.md).

## 3b. Product additions decided on 28 Dec 2026

* **All Indian metros live** (V1005): Bengaluru, Mumbai, Delhi NCR, Hyderabad, Pune, Chennai, Kolkata, Ahmedabad. Cities remain data; any country is added without code.
* **Hangout places pre-loaded:** an importer (`places` stream) fills every city with restaurants, cafes, bars, parks, lakes, museums, cinemas, markets, malls and viewpoints from OpenStreetMap (ODbL, attribution displayed, popularity heuristic from tag richness) so no home feed is empty. Events come from organizers and permitted sources.
* **"I'm going to a place or event on a date, see who else is going"** (`venue_visits`, events attendance): followers-only by default, public by explicit choice, never a home address, 60-day horizon, notifications `going_friend` and `going_match`, one-tap "make it a plan". Details in API.md and `docs/irl/PLACES.md`.
* **Ads on mobile only** (AdMob, UMP consent first, never in chat, sign-in, age, safety, report or going screens); no ads on the web.
* **OTA primary provider is our own update server** inside the API (`ota` stream, Expo Updates protocol with code signing), so there is no per-user cost ever; EAS Update stays as a build-time alternative (`IRL_UPDATES_PROVIDER=self|eas`). Because the update URL and code-signing certificate are baked into the binary, they are fixed before the first store build.
* **Web host:** Azure Container Apps default hostname (no domain purchase now). Android App Links and iOS associated domains reference it, so the hostname is fixed before the first store build.
* **Quality bar:** [docs/irl/UX-BAR.md](docs/irl/UX-BAR.md).

## 4. Multi-country design

* `cities` rows carry `country_code`, `timezone`, `currency`, `locale`, centre point and radius; a city is live when `status='live'`.
  Adding a city is data (admin dashboard or SQL), not code.
* Event times are stored as `timestamptz` and shown in the **city's** time zone; prices carry a currency code.
* Public URLs are `/{citySlug}/events/{slug}` (for example `/blr/events/live-music-weekend`).
* UI strings live in message catalogues (`en`, `hi`); category and interest names have per-locale columns. More languages are a catalogue plus a column.

## 5. Security model (summary; full review in docs/irl/SECURITY-REVIEW.md)

* TLS only (Caddy). HSTS, `nosniff`, `no-referrer` on the `/v1` chain; CORS allows only the configured web origins; CSRF is not applicable (bearer tokens, no cookies on the API).
* Passwords are never stored. Email codes and refresh tokens are stored as SHA-256 hashes; refresh rotation detects reuse and revokes the family.
* Per-route rate limits (Redis, existing `RateLimiter`) and per-user write quotas; idempotency keys on create endpoints; image upload limits (5 MB, 12 MP, JPEG or PNG only, re-encoded).
* Privacy: users choose profile and activity visibility; precise coordinates are never stored for users and never shown to others; events and venues have public coordinates by nature; the client sends its location only to rank results and the server discards it.
* Reports, blocks, suspension, account deletion (anonymise plus erase personal data) and data export are built in.
* No end-to-end encryption claim for the new messaging (TLS, authentication, authorisation only).

## 6. Cost summary

Details and the four user-count scenarios are in [docs/irl/COSTS.md](docs/irl/COSTS.md). Short version: the existing VM (about INR 900 per month)
carries the API to roughly a few thousand active users; web hosting about USD 5 per month; storage and egress free on R2 until 10 GB;
email, maps, push free. The first paid step-up is a managed Postgres at roughly 10,000 registered users.

## 7. Content and honesty rules

* No fabricated events in production. Sample content is flagged `confidence='demo'` (shown as "Sample"), loaded only when `irl.demo-data.enabled=true`.
* `confidence='suggestion'` marks curated ideas without a confirmed date ("Cubbon Park morning walk"); clients label them "Curated suggestion".
* No scraping. Ingestion accepts manual, organizer, admin, CSV and partner/feeds that the source permits (`event_sources.permission_status`).

## 8. Environment and deployment

See [docs/irl/ENVIRONMENT.md](docs/irl/ENVIRONMENT.md) and [docs/irl/DEPLOYMENT.md](docs/irl/DEPLOYMENT.md). Nothing in this repository deploys itself; releases are manual and need the owner's accounts.

## 9. Platform rules (replace the chat-only rules for new code)

The chat rules in `.github/copilot-instructions.md` remain in force for `relay/` legacy code, `android/` and `client-core/`. For `irl-api/`, `apps/`, `packages/`:

* Never log request bodies, tokens, codes, emails or coordinates.
* Never commit secrets; configuration comes from environment variables listed in docs/irl/ENVIRONMENT.md.
* Product analytics are allowed only through the first-party `analytics_events` pipeline described above.
* Public pages may show public content only; everything else needs authentication and an ownership or role check.
* Tests state what they demonstrate; docs never claim what was not verified.
