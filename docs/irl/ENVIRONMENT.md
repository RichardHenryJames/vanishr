# IRL Around: configuration

Every platform setting is `irl.*` (Spring relaxed binding: `irl.jwt.secret` = `IRL_JWT_SECRET`). "Relay variable" is what
`relay/src/main/resources/application-irl.yml` (profile `irl`) reads; the standalone development application (`application-irldev.yml`) reads the same names.
Secrets come from the environment only. Never commit values.

## Platform settings

| Property | Relay variable | Default (relay `irl` profile) | Meaning | Production |
|---|---|---|---|---|
| `irl.enabled` | `IRL_ENABLED` / profile `irl` | `false` without the profile | Switches the whole platform on | set `SPRING_PROFILES_ACTIVE=irl` |
| `irl.production` | `IRL_PRODUCTION` | `true` (`false` in code and dev) | Turns on the startup guard | keep `true` |
| `irl.web-base-url` | `IRL_WEB_BASE_URL` | `https://localhost` | Web origin for share and referral links | **required**, public https |
| `irl.api-base-url` | `IRL_API_BASE_URL` | `https://localhost` | API origin used in media URLs | **required**, public https |
| `irl.cors.allowed-origins` | `IRL_CORS_ORIGINS` | empty | Comma-separated browser origins for `/v1/**` | **required**, all https |
| `irl.jwt.secret` | `IRL_JWT_SECRET` | empty | HMAC key for access tokens and code hashes | **required**, at least 32 bytes |
| `irl.proxy.secret` | `IRL_PROXY_SECRET` (web: `API_PROXY_SECRET`) | empty | With it, the visitor address the web server forwards is trusted for rate limits; ignored below 32 characters | **required** by `compose.irl.yml` |
| `irl.mail.provider` | `IRL_MAIL_PROVIDER` | `none` (`acs` in compose) | `acs`, `brevo`, `console` (dev only) or `none` | **required**: `acs` or `brevo` |
| `irl.mail.from` | `IRL_MAIL_FROM` | empty | Sender, `Name <address>` (with `acs`, an address of the verified or Azure-managed domain) | **required** |
| `irl.mail.acs-endpoint`, `irl.mail.acs-access-key` | `IRL_MAIL_ACS_ENDPOINT`, `IRL_MAIL_ACS_ACCESS_KEY` | empty | Azure Communication Services email (key is secret) | **required** with `acs` |
| `irl.mail.brevo-api-key` | `IRL_MAIL_BREVO_API_KEY` | empty | Brevo API key (secret) | **required** with `brevo` |
| `irl.admin-emails` | `IRL_ADMIN_EMAILS` | empty | Comma-separated; these accounts become admins when they sign in | recommended (the owner) |
| `irl.moderation.auto-publish` | `IRL_AUTO_PUBLISH` | `true` | Members' content goes live without review | keep on |
| `irl.moderation.hide-after-reports` | `IRL_HIDE_AFTER_REPORTS` | `3` | Reports from established accounts that hide content (2 for sexual or underage) and alert admins | optional |
| `irl.stock-photos.manifest` | `IRL_STOCKPHOTOS_MANIFEST` | `data/photos/manifest.json` | Photos loaded at startup (CONTENT.md) | keep |
| `irl.google.client-ids` | `IRL_GOOGLE_CLIENT_IDS`, else `GOOGLE_WEB_CLIENT_ID` + `GOOGLE_ANDROID_CLIENT_IDS` | empty | Accepted Google audiences; **the first is the web client id** published in `/v1/meta` | needed for Google sign-in |
| `irl.apple.client-id` | `IRL_APPLE_CLIENT_ID` | empty | Apple audience (bundle or services id) | needed for Apple sign-in |
| `irl.media.directory` | `IRL_MEDIA_DIR` | `/data/irl-media` | Uploaded images; must be a persistent writable volume | **required** (guard checks it) |
| `irl.push.enabled` | `IRL_PUSH_ENABLED`, else `FCM_ENABLED` | `false` | Send FCM and Expo push | recommended |
| `irl.push.fcm-project-id` | `IRL_FCM_PROJECT_ID`, else `FCM_PROJECT_ID` | empty | Firebase project; empty = Expo tokens only | for FCM |
| (Google library) | `GOOGLE_APPLICATION_CREDENTIALS` | unset | Path of the FCM sender service account file, mounted read-only | for FCM |
| `irl.demo-data.enabled` | `IRL_DEMO_DATA` | `false` | Loads the clearly labelled sample data | **must be `false`** |
| `irl.review.email`, `irl.review.code` | `IRL_REVIEW_EMAIL`, `IRL_REVIEW_CODE` | empty | Store-review sign-in, see below | only during a review |
| `irl.analytics-retention-days` | `IRL_ANALYTICS_RETENTION_DAYS` | `60` | Raw analytics rows kept | optional |
| `irl.min-app-version.android` / `.ios` / `.web` | `IRL_MINAPPVERSION_ANDROID` ... | `1.0.0` | Older clients are asked to update | optional |
| `irl.features.<name>` | `IRL_FEATURES_<NAME>` | on, except `phoneLogin` | `map`, `plans`, `communities`, `messaging`, `organizers`, `instagramShare`, `phoneLogin`. `standInPhotos` (off) is switched in the `irl.app_settings` table, which overrides these | optional |
| `irl.home-cache-seconds` | `IRL_HOMECACHESECONDS` | `60` | Server cache of the anonymous home feed; `0` turns it off | keep |
| `irl.jobs.enabled` | `IRL_JOBS_ENABLED` | `true` | Retention and rollup schedule | keep on (one instance) |
| `irl.social.jobs.enabled` | `IRL_SOCIAL_JOBS_ENABLED` | `true` | Plan reminders and notification maintenance | keep on |

Other streams document their own settings: places import (`irl.places.*`) in `PLACES.md`, the update server (`irl.ota.*`) in `OTA-SERVER.md`.

## The production guard

With `irl.production=true` the application refuses to start, before any migration runs, when: the JWT secret is shorter than 32 bytes; the mail
provider is not `acs` or `brevo`, or its settings or sender are missing; CORS origins are empty or not https; a base URL is not https or points at the local
machine; demo data is on; or the media directory is not writable. The message names settings, never values.

## Store-review sign-in

Reviewers cannot receive emailed codes. Set **both** `IRL_REVIEW_EMAIL` (an address you do not use) and `IRL_REVIEW_CODE` (6 random digits) only while
Google or Apple is reviewing, put the pair in the console's review notes, then unset both. No mail is sent to that address; the account is an
ordinary user (never staff), every use is written to `irl.audit_log`, and ten wrong codes within an hour lock it for an hour. Half a configuration
is refused in every mode.

## Relay and database variables (unchanged by the platform)

`PORT`, `DATABASE_URL`, `DATABASE_USER`, `DATABASE_PASSWORD`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `TLS_KEYSTORE`, `TLS_KEYSTORE_PASSWORD`,
`INTERNAL_CA`, `FCM_ENABLED`, `FCM_PROJECT_ID`, `GOOGLE_WEB_CLIENT_ID`, `GOOGLE_ANDROID_CLIENT_IDS`, `JAVA_TOOL_OPTIONS`. The platform shares the
relay's `DataSource`, so the database at `DATABASE_URL` must have PostGIS.

## Azure / compose variables

Set in the host's private env file (`/opt/vanishr/.secrets/local.env`): `VANISHR_HOSTNAME`, `VANISHR_CERT_EMAIL`, `DATABASE_PASSWORD`,
`REDIS_PASSWORD`, `TLS_KEYSTORE_PASSWORD`, plus for the platform (`infra/compose.irl.yml`): `IRL_JWT_SECRET`, `IRL_PROXY_SECRET`, `IRL_WEB_BASE_URL`,
`IRL_CORS_ORIGINS`, `IRL_MAIL_FROM`, `IRL_MAIL_ACS_ENDPOINT` and `IRL_MAIL_ACS_ACCESS_KEY` (or `IRL_MAIL_PROVIDER=brevo` with `IRL_MAIL_BREVO_API_KEY`), `IRL_OTA_PUBLISH_TOKEN_SHA256`, and optionally `IRL_ADMIN_EMAILS`, `IRL_API_BASE_URL` (default
`https://$VANISHR_HOSTNAME`), `IRL_GOOGLE_CLIENT_IDS`, `IRL_APPLE_CLIENT_ID`, `IRL_REVIEW_EMAIL`, `IRL_REVIEW_CODE`. The OTA signing key is a
file, `/opt/vanishr/.secrets/ota/private-key.pem` (readable by UID 10001), see OTA-SERVER.md section 6.

## Development (`scripts/irl-dev.ps1`)

`IRL_DATABASE_URL`, `IRL_DATABASE_USER`, `IRL_DATABASE_PASSWORD`, `IRL_JWT_SECRET`, `IRL_MEDIA_DIR`, `IRL_API_BASE_URL`, `IRL_DEMO_DATA`,
`IRL_MAIL_PROVIDER=console`, `PORT`, `SERVER_ADDRESS` are set by the script; secrets are generated into `.irl-local/` (git-ignored).
`IRL_CORS_ORIGINS` (default `http://localhost:3000,:8081,:19006`), `IRL_WEB_BASE_URL` and `IRL_API_BASE_URL` can be set in your shell first.
