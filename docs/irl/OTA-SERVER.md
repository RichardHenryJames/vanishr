# IRL Around: self-hosted over-the-air (OTA) update server

Owner of this file: the `ota` stream. App-side behaviour and the release runbook are in `docs/irl/OTA.md` (mobile stream).

The IRL API serves JavaScript and asset updates to installed apps over the open **Expo Updates protocol**, so there is no per-user cost.
EAS Update stays available as a build-time switch (`IRL_UPDATES_PROVIDER=eas`); set `IRL_OTA_ENABLED=false` on the server when it is used.

The **update URL and the code-signing certificate are built into the app**. Changing either one needs a new store build.

## 1. Architecture

| Piece | Where |
|---|---|
| Server code | `irl-api/src/main/java/app/irlaround/api/ota/` |
| Schema | `irl-api/src/main/resources/db/irl/V1500__irl_ota.sql` (`irl.ota_releases`, `irl.ota_assets`, `irl.ota_release_assets`) |
| Files | `irl.ota.directory`: `assets/ab/cd/<hex sha-256>` (content-addressed, deduplicated) and `tmp/` (uploads being received) |
| Tests | `irl-api/src/test/java/app/irlaround/api/ota/` |
| Publish tools | `scripts/ota-self/` (Node 22+, no dependencies) |

* A **release** is one (runtime version, platform, channel) unit. At most one per target is `active` (enforced by a unique index).
  The others are `superseded` or `rolled_back`.
* The manifest endpoint answers from an in-memory snapshot of the active releases. It is dropped after every publish, rollback and cleanup,
  and reloaded at the latest after 60 seconds.
* Writes take a JVM lock and a PostgreSQL advisory lock and run in one transaction. Uploads are staged in `tmp/` and moved into place
  atomically, so a failed publish changes nothing that clients see.
* An hourly job keeps the newest 20 releases per target (and always the active one) and removes unreferenced assets and stale uploads.

## 2. Protocol implemented

* **Expo Updates protocol version 1 only.** Version 0 requests get `406`.
* Checked against: the [specification](https://docs.expo.dev/technical-specs/expo-updates-1/), the reference server
  `expo/custom-expo-updates-server`, and the `expo-updates` client source on `expo/expo` `main`. The app uses **Expo SDK 59**
  (`expo` 59.0.5, `expo-updates` 59.0.1).

### Request headers read

| Header | Use |
|---|---|
| `expo-protocol-version` | required, must be `1` |
| `expo-platform` | required, `android` or `ios` |
| `expo-runtime-version` | required |
| `expo-channel-name` | from `updates.requestHeaders`; default `production-play` |
| `expo-current-update-id`, `expo-embedded-update-id` | decide between manifest and directive |
| `expo-recent-failed-update-ids` | an update that failed to launch on the device is not offered again |
| `expo-expect-signature` | the response is signed only when this is present |
| `accept` | `multipart/mixed` (normal), or `application/expo+json` / `application/json` (manifest only) |

### Response

Headers: `expo-protocol-version: 1`, `expo-sfv-version: 0`, `expo-manifest-filters: channel="<channel>"`,
`expo-server-defined-headers: irl-ota-server="1"`, `cache-control: private, max-age=0`, `vary` on the request headers above.

The body is `multipart/mixed` with exactly one part: `manifest`, or `directive`. The optional `extensions` part is not sent (assets need no
extra request headers). Manifest fields: `id`, `createdAt`, `runtimeVersion`, `launchAsset`, `assets[]` (`hash` = base64url SHA-256,
`key` = hex MD5, `contentType`, `fileExtension`, `url`), `metadata.channel`, `extra.expoClient` (the public app config), `extra.scopeKey`.

| Situation | Response |
|---|---|
| Active update the device does not run | manifest |
| Device already runs it, it failed there, or nothing exists for this runtime, platform and channel | `{"type":"noUpdateAvailable"}` |
| Rollback to embedded is active | `{"type":"rollBackToEmbedded","parameters":{"commitTime":...}}` |
| Rollback active and the device is already on its embedded update | `noUpdateAvailable` |

### Code signing

RSA-2048 (or larger), `SHA256withRSA` over the exact bytes of the part body, sent in the part's `expo-signature` header as
`sig="<base64>", keyid="main", alg="rsa-v1_5-sha256"`. For a JSON response it is an HTTP header. Manifests and directives are both signed.
The client reads `sig` as a structured-field **string**, so it is quoted, not `:base64:` (the brief's notation).
A device that expects a signature from a server without a key gets `400 signing_unavailable`.

### Rollback and ordering

The client only applies an update (or `rollBackToEmbedded`) that is **newer** than what it runs, ordered by `createdAt` / `commitTime`.
So "roll back to previous" creates a new release that copies the previous one (new id, new time), like `eas update:republish`, and
`createdAt` strictly increases per target.

## 3. Endpoints

All routes are under `/v1/ota` with their own security filter chain. Publisher routes need `Authorization: Bearer <publisher token>`
(not a user sign-in token); the server stores only the token's SHA-256 and compares in constant time.

| Route | Access | Notes |
|---|---|---|
| `GET /v1/ota/manifest` | public | section 2 |
| `GET /v1/ota/assets/{hash}` | public | `Cache-Control: public, max-age=31536000, immutable`, `ETag` (304 on match), `Content-Length`, `nosniff`, no ranges |
| `GET /v1/ota/health` | public | `status`, `protocol`, `signing`, `keyId`, `publicKeySha256`, `database`, `storage`, `activeReleases`; `503` when degraded |
| `POST /v1/ota/publish` | publisher | below |
| `GET /v1/ota/releases` | publisher | query `runtime`, `platform`, `channel`, `status`, `limit` (1-200, default 50) |
| `POST /v1/ota/releases/{id}/rollback` | publisher | optional JSON `{"mode":"previous"\|"embedded","scope":"group"\|"release"}` |

**Publish.** Query: `runtime`, `platform` (`android`, `ios`, `all`), `channel`, `message` (500), `commit`, `by` (80).
Body: `application/x-tar`, or `multipart/form-data` where each field name is the file's relative path. Files: `metadata.json`, the
bundle(s) and assets it lists, optionally `expoConfig.json` and `ota-hashes.json` (`{"files":{"<path>":"<base64url sha-256>"}}`, verified).
Backslashes in `metadata.json` paths (Windows exports) are accepted. Answer `201`:
`{"releases":[...],"newAssets":n,"reusedAssets":n}`. With `all`, both releases share a `groupId`.

**Rollback.** `previous` serves the release before again (or the embedded bundle if there is none, reported as `fellBackToEmbedded`);
`embedded` sends `rollBackToEmbedded`. The default mode is `irl.ota.rollback-mode`. `scope=group` (default) also rolls back the other
platform published together with it.

Errors are `{"error":{"code":"...","message":"..."}}`: `400` bad input, `401` token, `404`, `406` protocol, `409` rollback not possible,
`413` size, `415` content type, `429` rate limit, `507` disk or quota.

## 4. Publishing: the CLI contract

The mobile stream's `ota-gate` calls this when the provider is `self`. Run from the repository root.

```powershell
# in apps\mobile, with the SAME environment variables as the build of the targeted binaries
npx expo export --platform android --output-dir dist
# repository root
$env:IRL_OTA_PUBLISH_TOKEN = '<publisher token>'
node scripts\ota-self\publish.mjs --dir apps\mobile\dist --runtime <fingerprint> --channel production-play `
  --platform android --api https://<api host> --message "What changed" --json
```

| Option | Meaning |
|---|---|
| `--dir`, `--runtime`, `--channel`, `--platform android\|ios\|all`, `--api` | required. `--api` is the API origin **without** `/v1`; `http` only for localhost |
| `--message`, `--commit`, `--by` | release notes; `--commit` defaults to the git HEAD of the project |
| `--project <dir>` | Expo app, used for `expo config` and the certificate; default: parent of `--dir` if it has `package.json` |
| `--expo-config <file>` / `--no-expo-config` | use a saved public config, or publish without (`Constants.expoConfig` is then empty in the app) |
| `--cert <file>` | default: `IRL_UPDATES_CERT_PATH`, `<project>/certs/irl-ota.crt`, `apps/mobile/certs/irl-ota.crt`, `.irl-local/ota/irl-ota.crt` |
| `--token-env <NAME>` | environment variable holding the token (default `IRL_OTA_PUBLISH_TOKEN`) |
| `--allow-unsigned` | only for development servers without a key or certificate |
| `--json` | one JSON line: `releases`, `newAssets`, `reusedAssets`, `verified`, `signed` |

**Exit codes:** `0` published and verified; `1` bad input; `2` refused (nothing published); `3` published but verification failed
(the message contains the rollback command).

Before uploading it checks that the server is healthy and signs with the key of the certificate. After uploading it requests the manifest
like a device, verifies signature and identity, downloads every asset and checks its hash.

```powershell
node scripts\ota-self\list.mjs --api https://<api host> --channel production-play
node scripts\ota-self\rollback.mjs --api https://<api host> --runtime <fp> --platform android --channel production-play --mode previous
node scripts\ota-self\verify-client.mjs --api https://<api host> --runtime <fp> --channel production-play --expect update   # read only
```

`rollback.mjs` also takes `--release <id>`, `--scope group|release`. Without `--mode` the server default applies.

## 5. Configuration

| Environment variable (property `irl.ota.*`) | Default | Meaning |
|---|---|---|
| `IRL_OTA_ENABLED` | `true` | `false` removes the server (EAS provider) |
| `IRL_OTA_DIRECTORY` | `.irl-local/ota-files` | persistent storage; **absolute in production** |
| `IRL_OTA_BASE_URL` | derived from the request | public origin used in asset URLs; **`https://` required in production** |
| `IRL_OTA_SIGNING_KEY_PATH` | none | PEM file, unencrypted PKCS#8 RSA; **required in production** |
| `IRL_OTA_SIGNING_KEY` | none | the PEM inline instead (`\n` allowed); wins over the path |
| `IRL_OTA_KEY_ID` | `main` | must match `codeSigningMetadata.keyid` in the app |
| `IRL_OTA_PUBLISH_TOKEN_SHA256` | none | hex SHA-256 of the publisher token; **required in production**; without it publishing is off |
| `IRL_OTA_DEFAULT_CHANNEL` | `production-play` | when the client sends none |
| `IRL_OTA_ROLLBACK_MODE` | `previous` | or `embedded` |
| `IRL_OTA_RETAIN_RELEASES` | `20` | per target, at least 2 |
| `IRL_OTA_SCOPE_KEY` | `irl-around` | `extra.scopeKey` |

Limits are in section 9. "Production" is `IRL_PRODUCTION=true`; the application then **refuses to start** when a required value above is
missing or unsafe.

## 6. Keys and token

**Create once**, on the owner's computer:

```powershell
node scripts\ota-self\gen-signing-key.mjs --out .secrets\ota --with-token
```

| File | Secret? | Goes to |
|---|---|---|
| `private-key.pem` | **yes** | the VM, `.secrets/ota/private-key.pem`, readable by the relay container user (UID 10001); **and an offline backup** |
| `irl-ota.crt` | no | `apps/mobile/certs/irl-ota.crt`, committed, built into the app |
| `publish-token.txt` | **yes** | the publisher's computer, as `IRL_OTA_PUBLISH_TOKEN` |
| `publish-token.sha256` | no, but keep private | `IRL_OTA_PUBLISH_TOKEN_SHA256` on the VM |

The certificate is valid for 10 years (`--years`). `/v1/ota/health` reports `publicKeySha256`; the tool prints the same value.
The script refuses to write secrets to a path in the repository that git does not ignore, and refuses to replace a key without `--force`.

**Rotate the token** (no store release): run the command with a new empty `--out` directory, use only the two `publish-token` files from it,
delete the rest, update the hash on the VM, restart, update the publisher's variable.

**Rotate the signing key:** it needs a store release. Generate into a new directory, build the app with the new certificate, release it, and
only then switch the server. The server holds one key, so older installs reject every update signed after the switch.

**If the private key is lost**, installed apps can never receive another OTA. A new key and a **store release** are required. Back it up.
**If it leaks**, someone who can also impersonate or control the update URL could push code to devices: rotate as above without delay.

## 7. Deploying on the VM

1. Persistent volume for the files, writable by UID 10001 (the relay container is `read_only`), for example at `/data/irl-ota`.
2. Mount the key read-only, for example `.secrets/ota/private-key.pem` to `/run/irl-ota/private-key.pem`.
3. Set `IRL_OTA_DIRECTORY`, `IRL_OTA_SIGNING_KEY_PATH`, `IRL_OTA_PUBLISH_TOKEN_SHA256`, `IRL_OTA_BASE_URL` (the public `https` origin).
4. Start, then check `https://<host>/v1/ota/health` shows `signing: true` and the expected `publicKeySha256`.

The relay's own filter chain and request limits do not apply to `/v1/ota/**`; TLS is still provided by Caddy and the relay.
`X-Forwarded-For`, `-Host` and `-Proto` are believed only from private or loopback addresses. This packaging is **not yet tested**.

## 8. Monitoring

* `GET /v1/ota/health`: alert on a non-200 answer, `signing: false`, or a changed `publicKeySha256`.
* Log lines: `OTA publish`, `OTA rollback`, `OTA maintenance removed`; errors `An update asset recorded in the database is missing on disk`,
  `OTA maintenance failed`. Tokens, request bodies and release contents are never logged.
* `507` on publish (`disk_low`, `quota_exceeded`): free disk space or lower `IRL_OTA_RETAIN_RELEASES`.

## 9. Limits

| Limit | Value | Property |
|---|---|---|
| Bundle / asset / release per platform | 30 MB / 15 MB / 100 MB | `max-bundle-size`, `max-asset-size`, `max-release-size` |
| One upload request | release limit + 4 MB (**both platforms together** with `all`) | |
| Files per upload; `metadata.json` and hashes; `expoConfig.json` | 5000; 1 MB each; 256 KB | |
| Publish attempts | 20 per hour per address (failed ones count) | `publishes-per-hour` |
| List and rollback | 240 per hour per address | |
| Manifest / asset requests | 600 / 1500 per minute per address | `manifest-requests-per-minute`, `asset-requests-per-minute` |
| Free disk required; OTA files quota | 2 GB; 2 GB | `min-free-space`, `max-directory-size` |

Rate limits are held in memory (single instance). Many phones can share one carrier address; raise the per-minute limits if `429` appears.

## 10. Disaster recovery

| Lost | Effect | Recovery |
|---|---|---|
| Files directory | asset downloads answer 404; devices keep what they run | restore from backup, or publish the same export again (missing files are rewritten) |
| Database | `noUpdateAvailable`; devices keep what they run | restore the backup, or publish again (the newer time makes devices take it) |
| VM | updates pause; the app still starts from its cached or embedded bundle | new VM, restore database and key, republish if files are gone |
| Publisher token | cannot publish | rotate (section 6) |
| Signing key | no more OTA for installed apps | store release (section 6) |

A bad update: `rollback.mjs`, then publish a fix. Treat rollback as needing the app to be able to start and check for updates; an update
that crashes on launch is handled first by the client's own error recovery, so always run the launch gate before publishing.

## 11. Local development

See `docs/irl/progress/ota.md` for the commands verified on this machine.

## 12. Tests

```powershell
$env:JAVA_HOME='C:\Users\parimalkumar\Desktop\Projects\vanishr\.tools\jdk21'; $env:PATH="$env:JAVA_HOME\bin;$env:PATH"
mvn -q -B -pl irl-api test "-Dtest=Ota*Test"   # needs Docker
node --test scripts/ota-self/
```

**Not verified:** a real `expo-updates` client installing an update from this server (emulator or device), iOS, and the production packaging
behind Caddy and the relay.
