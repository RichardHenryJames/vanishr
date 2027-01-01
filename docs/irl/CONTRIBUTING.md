# IRL Around: engineering rules for every stream

Read first: [ARCHITECTURE.md](../../ARCHITECTURE.md), [API.md](API.md), `packages/shared/src/types.ts`, [BUILD_PROGRESS.md](../../BUILD_PROGRESS.md).

## 1. Ownership (who edits what)

Streams work in parallel, so each owns directories. **Do not edit files you do not own.** If you need a change somewhere else, write it in
`docs/irl/notes/<your-stream>.md` (what, where, why) and the lead will apply it when merging.

| Stream | Owns | Branch / location |
|---|---|---|
| core | `irl-api/.../auth`, `.../users/Me*`, `.../catalog` (meta, cities), `.../notify/*Sender*`, startup guard, `relay/src/main/resources/application-irl.yml`, root and module `pom.xml`, `infra/postgres-postgis`, `infra/compose.irl.yml`, `scripts/irl-dev.ps1`, `docs/irl/BACKEND.md`, `docs/irl/ENVIRONMENT.md` | worktree `..\vanishr-wt\core`, branch `irl-core` |
| discovery | `irl-api/.../events`, `.../venues`, `.../organizers`, `.../feed`, `.../search`, `.../seo`, `.../ingest` (curated import), their demo seeders and tests | worktree `..\vanishr-wt\discovery`, branch `irl-discovery` |
| social | `irl-api/.../social` (follows, blocks, profiles, communities, plans, invitations), `.../messaging`, `.../notifications` (API + jobs) | worktree `..\vanishr-wt\social`, branch `irl-social` |
| admin | `irl-api/.../admin`, `.../safety` (reports), `.../analytics`, `.../jobs` (retention, rollups), `.../importer` (CSV) | worktree `..\vanishr-wt\admin`, branch `irl-admin` |
| places | `irl-api/.../places` (hangouts, "I'm going" visits, OSM importer, home-section provider, demo going data), `scripts/import-places.ps1`, `data/places/**` (generated datasets, only if small), `docs/irl/PLACES.md` | worktree `..\vanishr-wt\places`, branch `irl-places` |
| ota | `irl-api/.../ota` (self-hosted Expo Updates server), `scripts/ota-self/**`, `docs/irl/OTA-SERVER.md` | worktree `..\vanishr-wt\ota`, branch `irl-ota` |
| web | `apps/web/**` | main working tree |
| mobile | `apps/mobile/**`, `scripts/ota-*`, `docs/irl/OTA.md` | main working tree |
| brand | `brand/**`, `docs/irl/BRAND.md` | main working tree |
| content | `data/**`, `docs/irl/CONTENT.md` | main working tree |
| lead (not a stream) | `packages/shared/**`, `docs/irl/API.md`, `irl-api/.../model/Dtos.java`, `IrlSecurity.java`, `Db`/`common` and the test base class, `ARCHITECTURE.md`, `BUILD_PROGRESS.md` | main working tree |

Backend streams add new DTOs and response records **inside their own package** (not in `Dtos.java`) when the contract lacks them. Frontends use
`packages/shared` as is; propose additions in your notes file.

## 1a. Product bar and decisions (owner, 28 Dec 2026)

* **Quality:** a big-brand, Meta-level product. Read and meet [UX-BAR.md](UX-BAR.md): animation, sliders/carousels, shared-element transitions, haptics, measured smoothness. Screenshots and recordings are part of "done".
* **Scope:** launch in **all Indian metros** (Bengaluru, Mumbai, Delhi NCR, Hyderabad, Pune, Chennai, Kolkata, Ahmedabad are `live` in V1005), scalable to the world (cities are data).
* **Hangout places pre-loaded** in every city (OpenStreetMap import) and **"I'm going to <place or event> on <date>, see who else is going"** as a core social loop. See API.md "Places, hangouts and I'm going". Safety defaults (followers-only visibility) are mandatory.
* **Ads:** the mobile app keeps Google AdMob (as the legacy app did): banner/native units between feed sections and an interstitial rule, never in chat, sign-in, age, safety, report or going/visibility screens, consent (UMP) first. No ads on the web. Test ad units in every non-production build.
* **Listing:** the Expo app replaces the existing Play listing (`app.vanishr.android`).
* **Web host:** the free Azure Container Apps hostname for now (baked into Android App Links, so it cannot change without a store build).
* **OTA:** self-hosted update server (the `ota` stream) is the primary provider; EAS Update remains a build-time switch.
* **Credits:** stay on the Visual Studio credit; revisit at about 1,000 daily users.
* **Lead changes to shared contracts** (`packages/shared`, `Dtos.java`, `V1004+` migrations, `Spi`, API.md) arrive on branch `main`. Merge them into your branch with `git merge main` (clean, disjoint files) at a quiet moment and at the start of every session.

## 1b. If you are restarted

Agents can be cancelled at any time. Before doing anything else read your `docs/irl/progress/<stream>.md` and `git status`/`git log` of your tree, then **continue from where the files show you stopped** instead of restarting. Commit early and often (backend streams commit to their branch; frontend streams leave work in the tree and keep the progress note current).

## 2. Hard rules

1. **Never read, print or commit secrets:** `.secrets/`, `*.p12`, `*.jks`, `*.keystore`, `.env*` values, `google-services*.json`, `credentials.json`,
   `keystore.properties`, anything under RefOpen's env or credentials files. You may read RefOpen's *scripts and docs* as examples; never copy values.
2. **Never push, deploy, publish, submit to a store, purchase, or change Azure, DNS, Play Console or Expo production channels.** You may run local
   builds, local databases (Docker), emulators, and (mobile stream only) test OTAs on the `preview` channel as described in the mobile brief.
3. **Never log** request bodies, tokens, one-time codes, emails or coordinates. Never store user coordinates. Never expose a private field
   (email, exact position, blocked relationships, private-profile content) through a public or other-user endpoint.
4. **No fabricated production content.** Sample content is `confidence='demo'`, loaded only when `irl.demo-data.enabled=true`; ideas without a date are
   `suggestion`. UI labels them "Sample" / "Curated suggestion".
5. **Honesty:** never claim something works unless a command or test you ran shows it. Report what you could not verify.
6. **Stay inside the stack:** no new frameworks, no extra databases or brokers, no paid services, no AI calls for ordinary features. Near-zero running cost is a
   requirement (see COSTS.md).
7. **Platform rules:** `.github/copilot-instructions.md`. The old chat is retired: its server code and migrations are gone; `android/` and
   `client-core/` are kept for reference and the server does not build them.
8. Hindi text is written natively, not translated word for word. Every UI string exists in `en` and `hi`.
9. No dead buttons, no placeholder screens presented as finished, every list has loading, empty and error states, and every screen works at 360 px wide.

## 3. Backend conventions (irl-api)

* Java 21 (`C:\Users\parimalkumar\Desktop\Projects\vanishr\.tools\jdk21`; set `JAVA_HOME` and `PATH` to it in every shell, the default `java` is 17). Maven: `mvn -q -B -pl irl-api test "-Dtest=Name"` (quote `-D` arguments in PowerShell).
* Style: Spring MVC controllers returning the records in `model/Dtos.java` (or your own records), `Db` (named-parameter JDBC) with explicit `irl.` table names,
  no JPA, no Lombok. Controllers are thin; services hold rules; every write is one `@Transactional` unit.
* Use the shared building blocks in `common/`, `security/`, `users/Users`, `media/Images`, `notify/NotificationService`, `spi/Spi`: `Db`, `ApiException`,
  `Cursors` (keyset pagination: limit+1 rows, opaque cursor), `Text.checks()` (collect field errors), `Idempotency.run/guard`, `Geo`, `RateLimits`,
  `Viewer.require()/idOrNull()`, `Accounts.requireStaff/requireAdmin`, `AuditLog`, `Growth.firstAction`, `Users.notBlocked(...)`, `Images.load(...)` for batches.
* Public routes accept an optional bearer token; behaviour must be correct for anonymous, signed-in and blocked viewers. A hidden or forbidden item returns **404**.
* Queries: never load a whole table; use the indexes created in the migrations (GiST `&&`/`ST_DWithin` before `ST_Distance`, GIN `search`, trigram). Look at
  `EXPLAIN` for the hot paths (home, events list, search, map) on at least 5,000 generated events and record the findings in your notes.
* New schema goes in a new Flyway file inside your reserved range (`irl-api/src/main/resources/db/irl/V13xx__name.sql`): core 1010-1099, discovery 1100-1199,
  social 1200-1299, admin 1300-1399. Never edit V1000 to V1003.
* Tests: extend `app.irlaround.api.testing.IrlIntegrationTest` (real PostGIS container and real security chains; helpers `newUser`, `get`, `post`...). Do not modify that class;
  put your helpers in your own test package. Cover the success path, validation errors, authorisation (anonymous, other user, blocked user, non-member), privacy, pagination,
  idempotency/duplicates and the edge cases listed in the brief. Tests must fail when the behaviour is removed.
* Every module that stores personal data implements `Spi.ErasureContributor` and `Spi.ExportContributor`; seeders implement `Spi.DemoSeeder` and are idempotent.
* Commit to your own branch in your worktree in small commits (`git add -A; git commit`), with the trailer
  `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`. Do not merge, rebase onto other streams, or push.

## 4. Frontend conventions

* TypeScript strict, no `any` without a comment, API access only through `@irl/shared`'s client.
* Design tokens only from `@irl/shared` `tokens.ts` (no hard-coded colours). Manrope. Light and dark themes. Ivory background in light mode.
* Accessibility: 44 px tap targets, labels, focus order, contrast per BRAND.md, reduced motion.
* All dates are shown in the event's/city's time zone; prices with their currency; distances only when coordinates were sent.
* Analytics: `track()` through the first-party batch endpoint only.

## 5. Progress notes

Keep `docs/irl/progress/<stream>.md` current (what is done, what is verified and how, what is left, decisions, gotchas). A new engineer must be able to continue from
that file alone if you are interrupted. Update it after every significant step, not just at the end.

## 6. Final report format

When done reply with: what exists (paths), exact commands to run and test, test counts and results, what you could not verify, every deviation from
API.md or types.ts, and the notes you left for the lead.
