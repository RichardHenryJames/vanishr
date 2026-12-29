# Notes for the lead from the `ota` stream

Full reference: `docs/irl/OTA-SERVER.md`.

## Action needed

1. **Production start-up will fail without OTA settings** (core / hosting). `application-irl.yml` (branch `irl-core`) defaults
   `IRL_PRODUCTION` to `true`, and the update server then refuses to start unless all of these are set, or `IRL_OTA_ENABLED=false`:
   * `IRL_OTA_DIRECTORY`: absolute path on a persistent volume, writable by UID 10001 (the container is `read_only`).
   * `IRL_OTA_SIGNING_KEY_PATH`: the PEM key, mounted read-only from `.secrets/ota/private-key.pem`.
   * `IRL_OTA_PUBLISH_TOKEN_SHA256`: hex SHA-256 of the publisher token.
   * `IRL_OTA_BASE_URL`: the public `https://` origin.

   Please add the volume, mount and variables to the compose file and `docs/irl/ENVIRONMENT.md` (files the `ota` stream does not own).
2. **Stale OTA text** (lead): `ARCHITECTURE.md` lines 31 and 66 and `docs/irl/AZURE.md` line 37 still name EAS Update as the provider;
   line 88 of `ARCHITECTURE.md` (our own server is primary) is the current decision.
3. **Before the first store build** (owner): run `gen-signing-key.mjs`, back up the private key offline, and commit the public
   certificate as `apps/mobile/certs/irl-ota.crt`. It cannot be changed later without a store release.

## No change needed

* `IrlSecurity`: the brief asked for `/v1/ota/manifest`, `/v1/ota/assets/*` and `/v1/ota/health` in `PUBLIC_GET`. Not needed: the
  `ota` package has its own `@Order(0)` chain for `/v1/ota/**`. It has to, because the platform chain reads the publisher token as a user
  JWT and caps write bodies at 64 KB.
* Caddy: `infra/azure/Caddyfile` sets no request body limit, so uploads up to 104 MB pass.
* `.gitignore` already covers `.secrets/`, `.irl-local/` and `*.pem`.

## Deviations from the brief

* `expo-signature` is `sig="..."` (structured-field string, which the client parses), not `sig=:...:`.
* The optional `extensions` multipart part is not sent.

## Not verified

* Inside the relay application and behind Caddy (only the standalone dev host was run).
* A real `expo-updates` client on an emulator or device (mobile stream, after merge).
