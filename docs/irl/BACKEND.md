# IRL Around: backend

Java 21, Spring Boot, plain SQL. The platform is the `irl-api` module; in production it runs **inside the relay process** and shares its database.
Contract: [API.md](API.md). Settings: [ENVIRONMENT.md](ENVIRONMENT.md). Rules: [CONTRIBUTING.md](CONTRIBUTING.md).

## Layout (`irl-api/src/main/java/app/irlaround`)

| Package | What |
|---|---|
| `api` | `IrlAutoConfiguration` (on only when `irl.enabled=true`), `IrlProperties`, `IrlStartupGuard` |
| `api/common`, `api/security`, `api/net`, `api/spi`, `api/model` | Shared building blocks (below) and DTOs from the contract |
| `api/auth`, `api/users`, `api/catalog`, `api/notify`, `api/media`, `api/demo` | Sign-in, `/v1/me`, meta and cities, push, images, demo people |
| `api/social`, `communities`, `plans`, `messaging`, `notifications`, `admin`, `safety`, `analytics`, `jobs`, `importer` | Other streams |
| `dev` | `IrlDevApplication`, the standalone development application (and test application) |

Database: everything lives in schema `irl` of the shared database, migrated by Flyway when `Db` is constructed (`src/main/resources/db/irl`,
history `irl.flyway_schema_history`). The relay's own Flyway and `public` schema are untouched. Version ranges: core 1010-1099, discovery
1100-1199, social 1200-1299, admin 1300-1399.

## Run it

```powershell
.\scripts\irl-dev.ps1 -Start            # PostGIS in Docker (irl-dev-db, 127.0.0.1:55432) + API on http://localhost:8080 with demo data
.\scripts\irl-dev.ps1 -Start -Places    # also import data\places (OpenStreetMap), once the places code is in the tree
.\scripts\irl-dev.ps1 -Status | -Stop | -Reset
```

Sign in as any demo person (`demo.aanya@demo.irlaround.invalid`, `demo.admin@...`, `demo.mod@...`): `POST /v1/auth/email/start`, then read the code
from `GET /v1/dev/last-email-code?email=` (exists only with the console sender outside production). `-Start -NoBuild` skips the Maven build.
The script works in Windows PowerShell 5.1 and PowerShell 7 and from any worktree; all trees share the one database container and port.

Tests (Docker needed): `mvn -q -B -pl irl-api test` (quote `-D` arguments: `"-Dtest=MeTest"`), relay hosting: `mvn -q -B -pl relay -am test`.

## Conventions

* Thin `@RestController`s return records; services hold rules; one write = one `@Transactional` method.
* SQL through `Db` with named parameters and explicit `irl.` names. No JPA, no Lombok.
* Public `GET`s must be listed in `security/IrlSecurity` (`PUBLIC_GET`), everything else needs a bearer token. A hidden or forbidden item is **404**.
* Never log bodies, tokens, codes, emails or coordinates. Errors are `{"error":{"code","message","fields"?}}`.
* The application is one instance: rate limits, the account cache and the catalog cache are in memory.

## Shared building blocks

| Block | Signature | Example |
|---|---|---|
| `Db` | `p(name, value, ...)`, `list/one/column(sql, p, mapper)`, `update`, `count`, `exists`, `value`, `batch` | `db.one("SELECT role FROM irl.users WHERE id = :id", Db.p("id", id), (rs, i) -> rs.getString(1))` |
| `ApiException` | `invalid(field, msg)`, `unauthorized()`, `forbidden()`, `notFound()`, `conflict(msg)`, `duplicate(msg)`, `blocked()`, `rateLimited(s)` | `throw ApiException.notFound();` |
| `Text` | `clean`, `email`, `httpsUrl`, `instagram`, `slug`, `code(n)`, `checks()` | `Text.checks().length(name, 1, 60, "displayName").require(ok, "cityId", "Pick a city.").verify();` |
| `Cursors` | `limit(req)`, `encodeTime/decodeTimeId`, `encodeOffset/decodeOffset`, `page(rows, limit, cursorOf, map)` | fetch `limit + 1` rows, then `Cursors.page(rows, limit, r -> Cursors.encodeTime(r.at(), r.id()), this::toDtos)` |
| `Idempotency` | `run(user, endpoint, key, type, action)`, `guard(user, endpoint, fingerprint)` | `return idempotency.run(me, "plans", key, Plan.class, () -> create(body));` |
| `RateLimits` | `require(bucket, max, seconds)` (429) | `limits.require("waitlist:" + IrlSecurity.clientKey(request), 5, 3600);` |
| `Viewer` | `require()`, `idOrNull()`, `lang()` (`en`/`hi`) | `UUID me = Viewer.require();` |
| `Geo` | `POINT` (`:lng`, `:lat`), `columns(col, prefix)` / `read(rs, prefix)`, `validate`, `km(metres)` | `"SELECT " + Geo.columns("location", "l") + " FROM irl.venues"` |
| `AuditLog` / `Growth` | `record(actor, action, type, id, meta)` / `firstAction(user, action)` | `growth.firstAction(me, "follow");` |
| `Accounts` | `isActive`, `role`, `requireStaff`, `requireAdmin`, `invalidate(user)` | `accounts.requireStaff(Viewer.require());` |
| `Tokens` | `issue(user)`, `verify(jwt)`, `hmac(value)`, `sha256` | access tokens live 15 minutes |
| `Users` | `summaries(ids)`, `summary`, `inOrder`, `notBlocked(column, viewer)`, `blockedEither`, `follows`, `allows(visibility, owner, viewer)`, `requireActive`, `me` | `"... WHERE " + Users.notBlocked("p.user_id", viewer)` (binds `:viewer`) |
| `Images` | `columns(alias, prefix)` + `read(rs, prefix)`, `load(ids)`, `one(id)` | join `irl.media_assets` once, never one query per row |
| `NotificationService` | `create(user, type, title, body, actor, target, dedupeKey)`: in-app row always, push by preference, skips self and blocked | `notifications.create(owner, "follow", title, body, me, target, "follow:" + me);` |
| `HttpTransport` | outbound HTTP, replaced by a script in tests | used by Brevo, FCM, Expo, Apple keys |
| `spi/Spi` | `EventCards`, `VenueCards`, `CommunityCards`, `PlanCards` (inject as `ObjectProvider`), `DemoSeeder`, `HomeSectionProvider`, `ErasureContributor`, `ExportContributor` | every module with personal data implements the last two |

## Tests

Extend `app.irlaround.api.testing.IrlIntegrationTest`: real PostGIS (one container per JVM), real security chains, `newUser(name[, role])`,
`get/post/put/patch/delete(path, user, body)` returning `Result` (`status()`, `json()`, `header()`). The database is shared by all classes: create your
own users and filter by them. `rateLimits` is reset before each test. Core tests also use `coretest.CoreIntegrationTest` (fake Google and Apple keys,
sign-in helpers). Test classes with identical configuration share one Spring context, which matters on a slow machine.

## Jobs

`@Scheduled` methods in the owning package, UTC cron, run through `JobRunner.run(name, () -> counts)` (logs counts only, never throws). Every job is
idempotent and claims rows with `FOR UPDATE SKIP LOCKED`, so a second instance is harmless. `irl.jobs.enabled=false` switches the schedule off.

## Hosting inside the relay

`irl-api` is already a relay dependency; without `irl.enabled=true` it contributes no beans, routes or schema (`IrlDisabledTest`). The `irl` profile
(`relay/src/main/resources/application-irl.yml`) switches it on. `/v1/**` has its own security chain (order 1, bearer tokens, CORS, its own limits and
error shape); all other paths keep the relay's chain, TLS requirement and `{"error":"code"}` bodies (`IrlHostingTest`). Images are stored under
`IRL_MEDIA_DIR` (`/data/irl-media`, a named volume in `infra/compose.irl.yml`); the relay image creates that directory owned by uid 10001.

## PostGIS image

`infra/postgres-postgis/Dockerfile`: official `postgres:17-bookworm` (pinned) plus the PostGIS core module only (no raster, SFCGAL, topology or
GDAL). New clusters start with `jit = off`. Differences from the Alpine image it replaces:

| | Alpine (before) | PostGIS Debian (after) |
|---|---|---|
| User | 70:70 | 999:999 |
| C library / collation | musl (behaves like `C`) | glibc `en_US.utf8` |
| Data volume | `accounts` | `accounts_postgis` (new, set by `compose.irl.yml`) |
| Paths | `PGDATA=/var/lib/postgresql/data/pgdata`, `/var/run/postgresql` tmpfs | the same |

Read-only root filesystem, tmpfs, the TLS entrypoint and `pg_hba.conf` are used unchanged.

## Moving the production database (once)

The new image cannot open the old data directory. `infra/postgres-postgis/migrate.sh` dumps and restores instead:

1. Add the platform variables to `/opt/vanishr/.secrets/local.env` (ENVIRONMENT.md).
2. `sh /opt/vanishr/infra/postgres-postgis/migrate.sh` as root. It validates the configuration and builds images first, stops `https` and `relay`
   (downtime starts), dumps to `.secrets/pg-before-postgis-*.dump` (mode 600, personal data), restores into the new volume and compares the row
   count of every table. It refuses to run if the new volume already exists and never writes to the old one.
3. Start with the usual command plus `-f infra/compose.irl.yml` last. **Every later start must include it**: without it the stack silently goes
   back to the old volume and its old data. `infra/azure/start-host.sh` and `check-host.sh` need that change (`docs/irl/notes/core.md`).
4. Verify, then delete the dump.

Rollback: start without `compose.irl.yml`. Data written after the switch exists only in the new volume.
