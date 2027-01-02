# IRL Around: build progress

Updated after each phase. "Verified" means demonstrated by a command or test recorded here; anything else is "not verified".

Branch: `main` (pushed to origin; `irl-around` is kept at the same commit). Docs: [ARCHITECTURE.md](ARCHITECTURE.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), [docs/irl/AZURE.md](docs/irl/AZURE.md) (owner's subscription analysis), [docs/irl/CONTRIBUTING.md](docs/irl/CONTRIBUTING.md) (stream ownership).

## Live (1 January 2027)

* API: https://vanishr-dev-ec0d36067d.hhb5hebdbfagapbu.centralindia.sysgen.cloudapp.azure.com (existing VM `vanishr-dev`, OTA signing on).
  4 GB (B2pls_v2) since 31 December 2026. Publish with `pwsh scripts\publish-azure.ps1 -Action Publish`, or without the publish
  config: build the jar on the VM from the commit, copy `data/` and run `infra/azure/start-host.sh`. A data release needs
  `IRL_PLACES_IMPORT=all` and `IRL_CURATED_AUTOLOAD=true` in `.secrets/local.env` for one start, then remove them and start again.
  Updated 1 January 2027: 9 cities (Ranchi added), 23,595 places, 940 curated places, 778 photos. Restoring the nightly dump was tested.
* Web 1.0.8: https://irl-web.salmonmoss-bbde18e4.centralindia.azurecontainerapps.io (rg `irl-web-rg`, scales to zero). Image: push a tag
  `irl-web-v*`, then `scripts\deploy-irl-web.ps1`. Budget alerts are set.
* Email: Azure Communication Services (`irl-comm-keiaoh`, rg `vanishr-dev-rg`).
* Android: signed Play AAB 1.0.0 (100) from commit f079f53 passed `verify-aab.ps1`: `apps\mobile\.irl-local\builds\production-play-self-20261230T1730\`.
  The new home, Explore, fresh feed and other app changes of 31 December and 1 January are in build 101 (below) and `main`.
* Android 1.0.1 (101): signed Play AAB built on 2 January 2027 from commit e5fb4c3; all `verify-aab.ps1` gates passed (previous code 100,
  upload certificate `c78586eb...`), same runtime `143b21f9...` as build 100, so one OTA reaches both. Not uploaded yet:
  `apps\mobile\.irl-local\builds\production-play-self-20270102T1755\irl-around-1.0.1-101-production-play.aab`. Not run on a device.
* Glass design: floating frosted tab bar, detail-page controls and bars over content (app); frosted bars (web). Never on
  content; solid on Android below 12 and with "reduce transparency".
* Name: **IRL Around**; Play title `IRL Around: Events Near Me`. Meta has its own "IRL: Discover local events" app due 27 April 2027: keep our own
  icon and colours, never mention Meta; if they object, only the store title needs to change (the package ID stays).
* Content is India only (9 cities), but countries, cities, their text and what each city has are data. The name is meant to work worldwide.

### Left to do

1. Play Console: **in review since 31 Dec 2026** (production 100 (1.0.0) full rollout, en-US and hi-IN listing, graphics, app content).
   Managed publishing is off, so it goes live by itself on approval: check Publishing overview for the result. Store settings website still
   points to the old download site. The closed (31/32) testing tracks still carry the old app.
2. After release: `IRL_ANDROID_CERT_SHA256` on the web (Play signing and upload certificates); web origin in the Google OAuth client; test email
   code delivery; unset `IRL_REVIEW_*` after approval.
3. Owner: keep an offline backup of `.secrets\ota\private-key.pem`.
4. **Upload store build 1.0.1 (101)** (built, above) to Play production, with the release notes in `docs/irl/store/google-play.md` and no
   old-chats sentence. It removes that message, which build 100 still has (a first launch runs the built-in bundle, so an OTA cannot
   fix it). To rebuild (needs the upload key and `google-services.json`, neither in git):
   1. Use a clean `main` checkout on a short path (for example a worktree at `C:\irl`), then `npm ci` in `apps/mobile`. `.gitattributes`
      keeps `apps/mobile/.gitignore` and the OTA certificate LF; CRLF copies change the runtime.
   2. Set `IRL_SIGNING_KEYSTORE`, `IRL_SIGNING_PASSWORD`, `IRL_SIGNING_ALIAS`; JDK 17 and the Android SDK; put `google-services.json`
      at the root of the checkout you build in.
   3. `node scripts/build-aab-local.cjs --profile production-play --env-file <env file>` (it verifies the AAB too). A lost env file can be
      recreated: its values are public (API and web URLs above, `/v1/meta` `googleClientId`, the legacy app's AdMob ids,
      `IRL_GOOGLE_SERVICES_JSON=../../google-services.json`) and must reproduce build 100's `envHash` in `ota-runtimes.json`.
   4. `powershell -File scripts\verify-aab.ps1 -BuildJson <out>\build.json -PreviousVersionCode <last uploaded> -ExpectedCertSha256 c78586ebe29b1faaf3e828a3928366eb71c560461793ed856608e0eddbc5924c`.
   5. Commit the updated `ota-runtimes.json`.
5. Old chat clean-up (owner decision): delete its database tables and handle email deletion requests; replace the old APK download on
   the old website (keep `app-ads.txt` while Play lists that site).
6. Product: let people vote or reply on a shared plan without an account; follow places and hosts.

## Changes of 31 December 2026 and 1 January 2027

* Web and app: picture-first home and Explore, slim sidebar, city picker dropdown, filters only for what a city has, credits page with every photo.
* Server: once-only items with real photos first, 60 s cache and a different mix per visit, time-of-day sections, countries and city text as
  data, photo licences, photo takedown, campaign fields, patched libraries (Tomcat, Jackson, Log4j API, PostgreSQL driver).
* The old chat was retired: the server keeps only `/v1` and `/health`, Redis is gone, and the chat's database tables are left as they are.
* Verified: irl-api 710 tests, server 5, web 44 unit and 3 browser tests, mobile 23, shared 13; CI green. Not verified: the app on a real device.

## Fixed on 1 January 2027

* The API stopped answering about every two hours: the health check's `wget` left its `ssl_client` helper behind, Java (PID 1)
  never reaped it, and the zombies used up the relay's 160-process limit. The watchdog restarted it each time, after an outage of a
  few minutes. Fixed with `init: true` on the relay.
* The same photo appeared on many places in the Play app (build 100 shows the shared stand-in photos that the web hides). The
  server now sends stand-ins only while `standInPhotos` is on (V1802). Places listed twice are merged, closed ones hidden and
  wrong types fixed from `data/places/corrections.csv` (V1803 keeps `merged_into`).

## Fixed on 31 December 2026

* API outage (502): Tomcat's Poller thread had died (metaspace 91 of 96 MB), so no connection was read and nothing restarted it. Now: 128 MB
  metaspace, exit on out-of-memory, unhealthy after five misses, and `vanishr-relay-watchdog.timer`. Verified `/health` and `/v1/meta` 200.
* The `wget` health check and the nightly backup timer, both set up by hand on the VM, are now in the repo; `start-host.sh` installs the timers
  before starting the containers (the host has no cron).
* "This week" now includes events already under way today (they were hidden, which failed CI near midnight).
* Moved to a 4 GB VM (B2pls_v2) and published the server with that fix. The reboot showed Ubuntu's apport re-enabling dumps of privileged
  processes (`fs.suid_dumpable=2`), which also stopped deploys without a message; `start-host.sh` now disables it.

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
| Deployment (DEPLOYMENT.md, web image and workflow, VM overlay, PostGIS migration) | done, live | health and pages checked on the live hosts; old chat data intact |
| Store assets | icon, feature graphic with photos, 5 framed English screenshots | approved by the owner; `scripts/store-screenshots.cjs` |
| Store release build | done | `verify-aab.ps1`, all gates passed |

## Still to verify on a real phone

* Map labels and cluster counts: the Android emulator drops them (a known MapLibre Native emulator bug); the web map shows them.
* Two late fixes made after the last emulator build (long tab labels, light status icons on community pages): typecheck and lint only.

## Not available / needs the owner

* macOS (no iOS build), a domain, Apple Developer account.
