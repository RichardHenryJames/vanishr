# Progress: stream `ota` (self-hosted Expo Updates server)

Branch `irl-ota`, worktree `..\vanishr-wt\ota`. Brief: `docs/irl/briefs/ota.md`. Resume from the checklist below.

## Status

| Step | State |
|---|---|
| 0. Study spec, reference server and expo-updates client source | done (findings below) |
| 1. Migration V1500 (`ota_releases`, `ota_assets`, `ota_release_assets`) | done |
| 2. Properties, signer, tar/multipart readers, store | done |
| 3. Publish pipeline, release service, cache | done |
| 4. Controllers, own security chain, GC job | done |
| 5. Java tests | 57 passing (`-Dtest=Ota*Test`, 28 Dec 21:30) |
| 5b. Gaps: Windows backslashes in `metadata.json`, absolute directory in production, public request limits | done (59 tests) |
| 6. Node CLI (`scripts/ota-self`: gen-signing-key, publish, rollback, list, verify-client) | done, `node --test scripts/ota-self/` 5/5 (commit 866e6b7) |
| 7. Run a local server, publish a real Expo export, record the commands for mobile | **done** (28 Dec 23:30), see "For the mobile engineer" below. **The server is ready.** |
| 8. `docs/irl/OTA-SERVER.md`, `docs/irl/notes/ota.md` (notes for the lead) | done (commit 210a190) |

`irl-around` was merged at the start of the 28 Dec evening session (web/mobile/brand files only, no `irl-api` change).

## Findings that shaped the design (verified against expo/expo `main` and expo/custom-expo-updates-server)

* `expo-signature` is an **Expo SFV dictionary of strings**: `sig="<base64>", keyid="main", alg="rsa-v1_5-sha256"`. The brief wrote `sig=:...:`
  (RFC 8941 byte sequence); the client parser reads `sig` with `stringValue`, so the string form is the correct one (deviation recorded).
* The signature covers the exact UTF-8 bytes of the part body; directives (`noUpdateAvailable`, `rollBackToEmbedded`) are signed too and the client
  rejects an unsigned directive when code signing is configured.
* Client request headers (Android `FileDownloader.createRequestForRemoteUpdate`): `Accept: multipart/mixed,application/expo+json,application/json`,
  `Expo-Platform`, `Expo-Protocol-Version: 1`, `Expo-API-Version: 1`, `Expo-Updates-Environment`, `Expo-JSON-Error: true`, `EAS-Client-ID`,
  `Expo-Runtime-Version`, `Expo-Current-Update-ID`, `Expo-Embedded-Update-ID`, `Expo-Recent-Failed-Update-IDs` (SFV list of strings),
  `Expo-Extra-Params`, `Expo-Fatal-Error`, `expo-expect-signature: sig, keyid="main", alg="rsa-v1_5-sha256"`, plus `updates.requestHeaders`
  (`expo-channel-name`).
* A new update loads only if `commitTime` (manifest `createdAt`) is **after** the launched update's; a `rollBackToEmbedded` directive only if its
  `parameters.commitTime` is after the launched update's. So "rollback to previous" must publish a *new* release (new id, new createdAt) copying the
  previous one, exactly like `eas update:republish`.
* Non-launch assets require `fileExtension` (the client calls `getString`); the launch asset's is optional.
* Certificate rules (Android `CertificateChain.kt`): valid now, self-signed, `keyUsage` digitalSignature, `extendedKeyUsage` codeSigning
  (1.3.6.1.5.5.7.3.3), RSA key. Signature algorithm `SHA256withRSA`.
* Asset requests may carry `A-IM: bsdiff` for the launch asset (new, optional). A plain 200 without an `im` header is correct and is what we send.
* `IrlSecurity.BearerFilter` parses any `Authorization: Bearer` as a user JWT (401 for a publisher token) and caps write bodies at 64 KB, so the OTA
  routes get their **own** `@Order(0)` security chain inside `app.irlaround.api.ota` (no change to `IrlSecurity` needed).
* `spring.servlet.multipart.enabled=false` in the dev app, so uploads are parsed by our own streaming readers (tar and multipart/form-data).

## Local run results (28 Dec 2026)

Real `expo export` of the mobile app (SDK 59, `preview`, Android; 2.5 MB bundle, 26 assets) against the dev server:

* `publish.mjs`: published and verified (signature, manifest, 27 asset hashes). Publishing it again stored 0 new and 27 unchanged files.
* `verify-client.mjs --expect update`: 16/16 pass. `--expect rollback` after an embedded rollback: 12/12 pass.
* `rollback.mjs --mode previous` and `--mode embedded`, and `list.mjs`: exit 0.
* With `Host: 10.0.2.2:8095` (the emulator), the asset URLs in the manifest use `10.0.2.2:8095`.
* The server log has no warnings or errors and does not contain the publisher token.

## For the mobile engineer: exact commands

Before the merge run parts 1 and 3 from this worktree. After it the code is also at the repository root, but the test keys stay here.

### 1. Start the server (keep it running in its own shell)

```powershell
cd C:\Users\parimalkumar\Desktop\Projects\vanishr-wt\ota
docker start irl-ota-pg
# only if the container no longer exists:
# docker run -d --name irl-ota-pg -e POSTGRES_DB=irl -e POSTGRES_USER=irl -e POSTGRES_PASSWORD=<any> -p 127.0.0.1:55440:5432 postgis/postgis:17-3.5-alpine
# only if .irl-local\ota is missing (a new key means rebuilding the APK):
# node scripts\ota-self\gen-signing-key.mjs --out .irl-local\ota --with-token
$env:JAVA_HOME='C:\Users\parimalkumar\Desktop\Projects\vanishr\.tools\jdk21'; $env:PATH="$env:JAVA_HOME\bin;$env:PATH"
$env:PORT='8095'; $env:IRL_DEMO_DATA='false'
$env:IRL_DATABASE_URL='jdbc:postgresql://localhost:55440/irl'
$env:IRL_DATABASE_PASSWORD=((docker inspect irl-ota-pg --format '{{range .Config.Env}}{{println .}}{{end}}') -match '^POSTGRES_PASSWORD=')[0] -replace '^POSTGRES_PASSWORD=',''
$env:IRL_OTA_DIRECTORY="$PWD\.irl-local\ota-files"
$env:IRL_OTA_SIGNING_KEY_PATH="$PWD\.irl-local\ota\private-key.pem"
$env:IRL_OTA_PUBLISH_TOKEN_SHA256=(Get-Content .irl-local\ota\publish-token.sha256 -Raw).Trim()
mvn -B -ntp -pl irl-api spring-boot:run *> .irl-local\ota-server.log
```

Check: `Invoke-RestMethod http://localhost:8095/v1/ota/health` shows `status ok`, `signing True`.

After the merge, a normal IRL dev backend can serve updates instead: give it the three `IRL_OTA_*` variables above.

### 2. Build settings for the emulator APK (in `apps\mobile`)

```powershell
New-Item -ItemType Directory .irl-local -Force | Out-Null
Copy-Item C:\Users\parimalkumar\Desktop\Projects\vanishr-wt\ota\.irl-local\ota\irl-ota.crt .irl-local\irl-ota.crt
$env:IRL_BUILD_PROFILE='preview'
$env:IRL_UPDATES_URL='http://10.0.2.2:8095/v1/ota/manifest'
$env:IRL_UPDATES_CERT_PATH='./.irl-local/irl-ota.crt'
# then prebuild and build the RELEASE variant as usual (a debug build loads from Metro and never takes an OTA)
```

* The certificate path must be **relative to `apps/mobile`**: Expo's config plugin uses `path.join`, so an absolute path breaks prebuild.
  A path outside the project also breaks under `subst I:`. That is why it is copied.
* This is a test certificate. Never commit it as `certs/irl-ota.crt`; the store certificate comes from the owner's key.
* In a non-store profile a missing certificate is **silently** ignored. Check that the generated `AndroidManifest.xml` has
  `expo.modules.updates.CODE_SIGNING_CERTIFICATE`.

### 3. Publish an update (after building and installing the APK, then changing some JS)

```powershell
# in apps\mobile, same shell and variables as the build
npx expo export --platform android --output-dir dist
$runtime = tar -xOf android\app\build\outputs\apk\release\app-release.apk assets/fingerprint
$mobile = (Get-Location).Path
cd C:\Users\parimalkumar\Desktop\Projects\vanishr-wt\ota      # stay here even after the merge: the test keys are only in this worktree
$env:IRL_OTA_PUBLISH_TOKEN=(Get-Content .irl-local\ota\publish-token.txt -Raw).Trim()
node scripts\ota-self\publish.mjs --dir $mobile\dist --project $mobile --runtime $runtime --channel preview --platform android --api http://localhost:8095 --message "Emulator proof"
node scripts\ota-self\verify-client.mjs --api http://localhost:8095 --runtime $runtime --channel preview --cert .irl-local\ota\irl-ota.crt --expect update
```

The app downloads the update on one launch and runs it on the **next** (`fallbackToCacheTimeout: 0`): open, wait, force stop, open.
The client ignores an update published **before** the APK was built, so publish after building.

To prove rollback: `node scripts\ota-self\rollback.mjs --api http://localhost:8095 --runtime $runtime --platform android --channel preview --mode embedded`
(same token variable), then verify with `--expect rollback`.

**Not verified:** part 2 (APK build), reading `assets/fingerprint` from an APK, and anything on a device. Verified here: parts 1 and 3
with the runtime from `npx expo-updates runtimeversion:resolve --platform android`, which needs the same variables as the build.

## Decisions

See `docs/irl/OTA-SERVER.md`.

## Gotchas

* Windows file systems are case-insensitive: asset files are named by lowercase hex SHA-256, the URL carries base64url (the manifest `hash`).
