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
| 7. Run a local server, publish a real Expo export, record the commands for mobile | in progress (DB container `irl-ota-pg` on 55440, keys in `.irl-local/ota/`, server on **8095**: 8080 is used by the core stream) |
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

## Decisions

(see `docs/irl/OTA-SERVER.md` once written)

## Gotchas

* Windows file systems are case-insensitive: asset files are named by lowercase hex SHA-256, the URL carries base64url (the manifest `hash`).
