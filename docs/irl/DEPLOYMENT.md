# IRL Around: deployment

Live since 30 December 2026 (BUILD_PROGRESS.md). Every step that changes Azure, Google Play or a production database needs the owner's go-ahead.
Costs: [AZURE.md](AZURE.md). Settings: [ENVIRONMENT.md](ENVIRONMENT.md). Updates: [OTA-SERVER.md](OTA-SERVER.md).

## 0. Before the first deployment

| Need | How |
|---|---|
| All tests green | `.github/workflows/irl.yml`, or locally (BACKEND.md, app READMEs) |
| OTA signing key and publish token | `node scripts\ota-self\gen-signing-key.mjs --out .secrets\ota --with-token`. Commit `irl-ota.crt` as `apps\mobile\certs\irl-ota.crt`. **Back up the private key offline**: without it installed apps can never be updated |
| Email codes | A free Brevo account, a verified sender and an API key |
| Google sign-in (optional) | Web and Android OAuth client ids (the existing Firebase project) |
| VM memory check | Measured: it fits, with Postgres capped at 192 MB by `compose.irl.yml` (AZURE.md). After the switch check `free -m` and `check-host.sh`; resizing the VM costs money and needs approval |

The web hostname is baked into the Android App Links, so deploy the web app (step 1) and confirm its hostname before the first store build.

## 1. Web app (Azure Container Apps, scale to zero)

1. GitHub > Actions > **IRL web image** > run with a version tag, for example `1.0.0`. After the first run make the `irl-web` package public.
2. `.\scripts\deploy-irl-web.ps1 -Image ghcr.io/richardhenryjames/irl-web:1.0.0 -ApiBaseUrl https://<vm-hostname>` prints the plan.
   Add `-Apply` to create it. It prints the permanent hostname.
3. Run it again with `-SiteUrl https://<web-hostname>` (and `-GoogleClientId`, `-AndroidCertSha256` when known). The pages show errors until step 3.

## 2. Ship the backend (no behaviour change yet)

```powershell
mvn -q -B -pl relay -am -DskipTests package
.\scripts\publish-azure.ps1 -Action Publish
```

This uploads the new relay jar, the IRL overlay, the PostGIS image files and the data (places, curated suggestions, photos). Until the
database has been moved (`.secrets/irl-enabled` is missing) the stack starts exactly as before, and the new module stays off.

## 3. Switch IRL on (a few minutes of downtime for the legacy chat)

On the VM, as root, in `/opt/vanishr`:

1. Append to `.secrets/local.env` (values from ENVIRONMENT.md): `IRL_JWT_SECRET` (`openssl rand -base64 48`),
   `IRL_PROXY_SECRET` (`openssl rand -hex 32`; give the web deploy the same value with `-ProxySecret`),
   `IRL_WEB_BASE_URL=https://<web-hostname>`, `IRL_CORS_ORIGINS=https://<web-hostname>`, `IRL_MAIL_FROM`, `IRL_MAIL_ACS_ENDPOINT`,
   `IRL_MAIL_ACS_ACCESS_KEY` (Azure Communication Services email), `IRL_ADMIN_EMAILS` (the owner),
   `IRL_OTA_PUBLISH_TOKEN_SHA256` (from `publish-token.sha256`), and optionally `IRL_GOOGLE_CLIENT_IDS`.
2. Copy `private-key.pem` to `.secrets/ota/private-key.pem`, then `chown 10001:10001` and `chmod 400`. Transfer it over SSH or an Azure run
   command with **protected** parameters, never inside a plain script.
3. `sh infra/postgres-postgis/migrate.sh`: builds the images, stops the relay, dumps, restores into the PostGIS volume, compares row counts and
   writes `.secrets/irl-enabled`. It never changes the old volume.
4. First load of places and suggestions: add `IRL_PLACES_IMPORT=all` and `IRL_CURATED_AUTOLOAD=true` to `.secrets/local.env`.
5. `sh infra/azure/start-host.sh` (it adds `compose.irl.yml` because of the marker, and waits up to 15 minutes for the first load).
6. When the log shows the import finished, remove the two lines from step 4 and run `start-host.sh` again.

## 4. Verify

```powershell
curl.exe -s https://<vm-hostname>/v1/meta          # cities, categories, flags
curl.exe -s https://<vm-hostname>/v1/ota/health    # signing true, publicKeySha256 as printed by the key tool
curl.exe -s https://<web-hostname>/healthz
```

Then open the web app, sign in with an email code, check a city's places and run `sh infra/azure/check-host.sh` for memory and restarts. The legacy
Vanishr chat must still connect. Delete the database dump afterwards (it holds personal data).

## Running it

`start-host.sh` (every deploy runs it) keeps three things automatic: internal certificates are issued for ten years (older one-year ones are replaced
on the next run); the `vanishr-db-backup.timer` systemd timer dumps the database to `/opt/vanishr/backups` at about 03:00 IST, keeping seven days;
and `vanishr-relay-watchdog.timer` restarts the relay when its health check keeps failing (`systemctl list-timers 'vanishr-*'`). The host has no cron.
The public HTTPS certificate renews itself (Caddy). To restore a dump: `docker exec -i <postgres container> pg_restore -U vanishr -d vanishr --clean < dump`.

## Roll back

* Before step 3.3: nothing changed.
* After the migration: remove `.secrets/irl-enabled` and run `start-host.sh`. The stack returns to the old volume; data written after the switch
  stays in the new volume only.
* Web: `az containerapp revision list` and activate the previous revision, or redeploy the previous tag.
* Mobile: `node scripts\ota-self\rollback.mjs` (OTA-SERVER.md). Native problems need a new store build.

## Mobile release

The store build and every later update are described in [OTA.md](OTA.md). Update the Play listing and Data safety form from
`docs/irl/store/` before the first upload; upload with the existing upload key (the app keeps `app.vanishr.android`).
