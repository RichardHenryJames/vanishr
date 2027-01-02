# IRL Around API (`/v1`)

JSON shapes: [packages/shared/src/types.ts](../../packages/shared/src/types.ts) (authoritative). This file lists endpoints and the rules behind them.
Base URL in development: `http://localhost:8080` (profile `irl`, TLS off in dev). Production: `https://<api-host>/v1`.

## Conventions

* **Auth levels:** `public` (works anonymously, personalised if a token is sent), `user`, `org` (member of the organizer in question), `mod` (moderator or admin), `admin`.
  Token: `Authorization: Bearer <jwt>`. Access token 15 minutes; refresh token 60 days, rotated on every use; reuse of a rotated token revokes its whole family.
* **Errors:** `{ "error": { "code", "message", "fields"? } }`. 400 `validation_failed` (with `fields`), 401 `unauthorized`, 403 `forbidden`, 404 `not_found`
  (also used for content the viewer may not see, so existence is not leaked), 409 `conflict`/`duplicate`, 410 `gone`, 413 `too_large`, 415 `unsupported_media`, 429 `rate_limited` (with `Retry-After`).
  Messages never echo request bodies.
* **Pagination:** `?limit=` (default 20, max 50) and `?cursor=` (opaque). Response `{ items, nextCursor }`. Keyset based; never offset.
* **Idempotency:** `POST` creates for events, plans, communities, posts, messages and reports accept `Idempotency-Key` (8 to 80 chars). A repeat with the same key and user returns the first result.
  Without a key, an identical create by the same user within 60 seconds returns 409 `duplicate`.
* **Time:** UTC ISO-8601. Clients display in the city's `timezone`. "Today", "tomorrow" and "weekend" are evaluated in the city's time zone (weekend = Friday 17:00 to Sunday 23:59).
* **Distance:** only returned when the request has `lat` and `lng`. The server never stores them and never logs them. Ordering by distance uses `ST_Distance` on `geography` with the GiST index (`ST_DWithin` first).
* **Blocks:** content authored by users who blocked the viewer, or whom the viewer blocked, is excluded from every list and 404s on direct access (messages, comments, posts, profiles, plans).
* **Caching:** anonymous requests without `lat`/`lng` get `Cache-Control: public, max-age=30, stale-while-revalidate=120` and a strong `ETag` on detail endpoints and the home feed; any request with `Authorization` or coordinates gets `private, no-store`. Always `Vary: Authorization, Accept-Language`.
* **Language:** `Accept-Language` (`en`, `hi`) only affects server-generated strings (ranking reasons, section titles, push text) and city introductions (`City.intro`). Entity names come in `names` maps.
* **Rate limits** (per user, or per IP-hash when anonymous; fixed windows held in memory by the server): auth 10/min/IP, email code 3/10 min/address, search 60/min, writes 60/min, event create 10/day (non-organizers 3/day), messages 30/min, reports 10/day, uploads 20/hour, analytics 30 batches/min.
* **Privacy:** user coordinates are never persisted. Email addresses are never returned to anyone except their owner and admins.

## Public and meta

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/v1/meta` | public | `MetaResponse`: live and coming-soon cities and countries, categories, interests, **venue types**, feature flags. Cache 5 min (`private` when signed in). |
| GET | `/v1/cities` | public | `City[]` (status live or coming_soon), each with its `intro` in the request language (English when missing, null when none) and `content`: `categoryIds` with places, upcoming public events or communities, and `venueTypeIds` with places (refreshed every 10 minutes). Clients offer only those filters. |
| GET | `/v1/cities/{slug}` | public | `City`. |
| POST | `/v1/cities/{slug}/waitlist` | public | `{ email }` for coming-soon cities. 204. |
| GET | `/v1/credits/photos?cursor&limit` | public | `Page<PhotoCredit>`: author, licence and source of every third-party library photo, one entry per source page, for the credits page. Anonymous responses are cached for a day. |
| GET | `/v1/seo/sitemap?type=events\|venues\|communities\|cities&page=1` | public | `{ urls: {path, lastModified}[], hasMore }`, 5000 per page, published public content only. |

Feature flags: the built-in defaults, overridden by `irl.features.*` and then by boolean rows of `irl.app_settings`. `standInPhotos` (default **false**)
controls representative stand-in photos (see "Places"). Countries and their cities are data: see "Admin".

## Auth

| Method | Path | Body | Result |
|---|---|---|---|
| POST | `/v1/auth/email/start` | `{ email }` | 204. Sends a 6-digit code (10 min, 5 attempts). Always 204 so addresses cannot be probed; per address 3 per 10 min and 10 a day. 429 past the per-network daily cap (100) or the total mail budget (280 a day). |
| POST | `/v1/auth/email/verify` | `{ email, code, referralCode?, adultConfirmed? }` | `AuthResult`. Creates the user on first use. |
| POST | `/v1/auth/google` | `{ idToken, referralCode?, adultConfirmed? }` | `AuthResult`. Verifies audience (web and Android client ids from config), signature, expiry. |
| POST | `/v1/auth/apple` | `{ identityToken, fullName?, referralCode?, adultConfirmed? }` | `AuthResult`. Verifies against Apple JWKS, audience = bundle id. |
| POST | `/v1/auth/refresh` | `{ refreshToken }` | `AuthResult` (new pair). |
| POST | `/v1/auth/logout` | `{ refreshToken }` | 204. Revokes the family. |

New accounts are created with a generated username (`name` plus digits) and `displayName` from the provider; the user finishes it in onboarding. `adultConfirmed` is required (true) for new accounts: the product is 18+.

## Me

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/v1/me` | user | `Me`. |
| PATCH | `/v1/me` | user | Any of `displayName, username, avatarImageId, cityId, locale, bio, website, instagramHandle, visibility, activityVisibility, showAttended, onboardingDone`. Username unique, 3 to 30 of `a-z0-9_.`. |
| PUT | `/v1/me/interests` | user | `{ interestIds: string[] }` (max 20), replaces the set. |
| GET/PUT | `/v1/me/preferences` | user | `Preferences` (notification keys: follows, invites, plans, reminders, community, organizer, messages, **going**, email). Also `PATCH /v1/me` accepts `goingVisibility` (`public\|followers\|private`, default followers). |
| DELETE | `/v1/me` | user | Account deletion: anonymises the user row (`Deleted user`, email and username freed), deletes identities, tokens, push tokens, interests, follows, blocks, attendance, saves, plan memberships, community memberships, notifications, search history, DM conversations; keeps public content only as anonymous. 204. Requires `{ confirm: "DELETE" }`. |
| GET | `/v1/me/export` | user | JSON export of everything stored about the user. |
| POST | `/v1/me/push-tokens` | user | `{ token, platform, deviceLabel? }`. |
| DELETE | `/v1/me/push-tokens/{token}` | user | |
| GET | `/v1/me/saved` | user | `Page<EventCard>` newest save first. |
| GET | `/v1/me/events?status=going\|interested&when=upcoming\|past` | user | `Page<EventCard>`. |
| GET | `/v1/me/plans` | user | `Page<PlanSummary>` (joined or invited). |
| GET | `/v1/me/communities` | user | `CommunitySummary[]`. |
| GET | `/v1/me/organizers` | user | `OrganizerDetail[]` the user belongs to. |
| GET | `/v1/me/referral` | user | `ReferralInfo`. |
| GET | `/v1/me/blocks` | user | `UserSummary[]`. |
| GET/DELETE | `/v1/me/search-history` | user | `string[]` newest first (max 20) / clear all. `DELETE /v1/me/search-history/{query}` removes one. |
| GET | `/v1/me/invitations` | user | `Page<Invitation>` (pending first). |

## Users and social graph

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/v1/users/{usernameOrId}` | public | `UserProfile`. Honours `visibility` (`private` and not self: `restricted=true`, no lists) and `activityVisibility` for `upcoming`/`attended`. |
| GET | `/v1/users/{id}/followers`, `/following` | public | `Page<UserSummary>`. Hidden when the profile is private to the viewer. |
| PUT/DELETE | `/v1/users/{id}/follow` | user | Private profiles create a `pending` follow. |
| GET | `/v1/me/follow-requests` | user | `UserSummary[]`; `POST /v1/me/follow-requests/{userId}/accept\|decline`. |
| PUT/DELETE | `/v1/users/{id}/block` | user | Block also removes follows both ways and takes each out of plans the other hosts. |
| POST | `/v1/events/{id}/invite` | user | `{ userIds: Uuid[] }` (max 20, only your followers). Sends `invitation` notifications. Plan and community invitations skip non-followers too. |

## Discovery

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/v1/cities/{slug}/home?lat&lng&radiusKm&variant` | public | `HomeFeed`. See "Home feed". |
| GET | `/v1/collections/{id}?lat&lng` | public | `CollectionDetail`: a **published** curated collection (the ones the home feed lists; drafts and hidden cities are 404) with its `items` in the curator's order, each `{ type: 'event'\|'venue'\|'community', event\|venue\|community }`. Only public content is returned, the same for everyone: published public events (completed or cancelled ones drop out), active places, active public communities. Content from blocked people is left out. `lat,lng` fill `distanceKm`. Cached like other detail endpoints. |
| GET | `/v1/events` | public | `Page<EventCard>` filtered by `EventQuery`. Default sort `relevance` (ranking below) when `city` is given. |
| GET | `/v1/events/map?city&bbox=west,south,east,north&category&when&from&to&free&priceMax&q` | public | `MapResponse`, at most 300 pins, ordered by ranking; `truncated` when more exist. Date and price filters mean the same as on `GET /v1/events`. Uses `&&` on the GiST index. |
| GET | `/v1/events/{id}` and `/v1/cities/{city}/events/{slug}` | public | `EventDetail`. Draft, pending, rejected, removed: only creator, organizer members, mods. `unlisted`: anyone with the link. Records nothing; clients send `event_view`. |
| GET | `/v1/events/{id}/similar` | public | `EventCard[]` (same category and nearby dates, then same venue), max 12. |
| GET | `/v1/events/{id}/attendees?status=going\|interested` | public | `Page<UserSummary>`; people the viewer follows first; honours `activityVisibility` (hidden users are counted but not listed). |
| GET | `/v1/events/{id}/comments` | public | `Page<Comment>`. |
| POST | `/v1/events/{id}/comments` | user | `{ body, parentId? }`. |
| DELETE | `/v1/events/{id}/comments/{commentId}` | user/mod | Author, event organizer members, mods. |
| POST | `/v1/events` | user | `EventInput`. See "Event creation". Returns `EventDetail`. |
| PATCH | `/v1/events/{id}` | org/creator | Same fields. Changes to time, venue or location notify attendees (`event_changed`). |
| POST | `/v1/events/{id}/cancel` | org/creator | `{ reason }`. Notifies attendees (`event_cancelled`). |
| DELETE | `/v1/events/{id}` | org/creator | Soft remove (status `removed`). |
| PUT/DELETE | `/v1/events/{id}/save` | user | Idempotent. |
| PUT/DELETE | `/v1/events/{id}/attendance` | user | PUT `{ status: 'interested' \| 'going' }`. Going or interested joins the event conversation. |
| POST | `/v1/events/{id}/share` | public | `{ channel }`. Counts a share; returns `{ url }`. |
| GET | `/v1/events/{id}/conversation` | user | `Conversation` (created on demand). Only attendees may read or post. |
| GET | `/v1/venues` | public | `Page<VenueSummary>` (`city, q, category, lat, lng, radiusKm, bbox`). |
| GET | `/v1/venues/{id}` and `/v1/cities/{city}/venues/{slug}` | public | `VenueDetail`. |
| POST | `/v1/venues` | org | `{ name, description, cityId, address, locality, location, categoryIds, kind, coverImageId, website, instagramHandle, organizerId }`; non-verified organizers: `pending_review`. PATCH `/v1/venues/{id}`. |
| POST | `/v1/venues/{id}/photos` | user | `{ imageId }` of the caller's own upload; returns `VenueDetail` (201). The oldest visible visitor photo becomes the cover of a place without its own. 409 if already added; 30 per place, 10 per person a day. Reported with target type `venue_photo` and hidden automatically like other content; `VenueDetail.visitorPhotoIds` says which gallery images can be reported. |
| POST | `/v1/organizers` | user | `{ name, description, cityId, website, instagramHandle, logoImageId }`. Creator becomes owner. |
| GET/PATCH | `/v1/organizers/{id}` and `/v1/organizers/by-slug/{slug}` | public/org | `OrganizerDetail`. |
| GET | `/v1/organizers/{id}/events?status=&cursor&limit` | org | `Page<OrganizerEvent>`: the team's events in any state (including `pending_review`, `rejected`, `cancelled`), latest start first. `removed` ones only with `status=removed`. `reviewStatus` is `pending`, `approved` or `rejected`; `rejectionReason` is the moderator's note. Others 403. |
| POST | `/v1/organizers/{id}/verification-request` | org | `{ evidence }`. |
| GET | `/v1/organizers/{id}/analytics?days=30` | org | `OrganizerAnalytics`; event rows carry `slug` and `citySlug` for links. |
| POST | `/v1/organizers/{id}/announcements` | org | `{ eventId, message }`. Notifies attendees of that event (`organizer_announcement`), max 3 per event per day. |
| GET | `/v1/search?q&city&types=events,venues,...&lat&lng&limit` | public | `SearchResults` (limit applies per type, default 5). Full text on `tsvector`, typo tolerance through `pg_trgm` similarity >= 0.3. Records search history for signed-in users (not for empty or 1-character queries). |
| GET | `/v1/search/suggest?q&city` | public | `Suggestion[]` (max 8), prefix and trigram match over events, venues, communities, categories, localities. |
| GET | `/v1/search/events?q&...` | public | Same as `GET /v1/events` with `q` required (kept for client clarity). |

## Places, hangouts and "I'm going"

Every live city starts with real places (restaurants, cafes, bars, parks, lakes, museums, cinemas, markets, malls, viewpoints ...) imported from OpenStreetMap (ODbL; `© OpenStreetMap contributors` is stored in `venues.attribution`), plus curated landmarks and organizer-created venues. Venue types come from `MetaResponse.venueTypes` (localised names and icons). Most places have no photo of their own. Representative photos of the venue type exist (`ImageRef.representative = true`), but one picture then appears on many places, so the server sends them only while the `standInPhotos` setting is on; while it is off, `cover` is null and `images` is empty for those places, in every response, so that older apps show their own fallback art too. Clients label stand-ins "Representative image" and never save them as anyone's own picture (see CONTENT.md). Responses carry no source credit: a venue's `attribution` is null, and library photos have no `attribution`, `license`, `licenseUrl` or `sourceUrl`. The credits page (`/v1/credits/photos` and the web `/credits`) credits OpenStreetMap and every third-party photo, and the map shows its credit for five seconds before folding it into an ⓘ.

People can say **"I'm going to this place on this date"** and see who else is going. This reveals a person's future whereabouts, so it is built to be safe by default:

* Each entry has a `visibility`: `followers` (default, from `user_profiles.going_visibility`), `public` (explicit opt-in) or `private` (counted in totals, never listed). Identities are listed only as far as each entry's visibility allows; blocked pairs never see each other.
* `followers` (shown as "Friends") means people who follow the owner **and whom the owner follows back**: public profiles accept followers automatically, so a follow alone never reveals whereabouts. The same rule applies to event activity and plan discovery.
* Places only (public venues, never a home address), dates from today to +60 days in the venue's city time zone, max 10 entries per user per day, 30 per rolling 30 days of future plans.
* Totals (`count`) include every visibility; very small totals are shown as is (never "someone you know is here" for a stranger).
* 18+ only (already enforced at sign-up). Reports on any person work from these lists.

| Method | Path | Auth | Notes |
|---|---|---|---|
| PUT | `/v1/venues/{id}/going` | user | `{ date, window?, visibility?, note? }` upserts the caller's entry for that date; returns `VenueGoing`. Sets `Growth.firstAction('going')`. Notifies people who **follow the caller** and qualify (visibility followers/public): `going_friend` ("Aanya is going to Toit on Saturday"), at most 3 such notifications per recipient per day, deduplicated per (person, venue, date), never for `private`. If the recipient already has an entry for the same venue and date: `going_match` ("You and Aanya are both going to Toit on Saturday. Make it a plan?"), target = the venue. Rate limit 60 writes/hour. |
| DELETE | `/v1/venues/{id}/going?date=` | user | Clears that entry; returns `VenueGoing`. |
| GET | `/v1/venues/{id}/going?from=&days=14` | public | `VenueGoing`: for each day `count`, `friends` (people the viewer follows who are going; empty when anonymous), `people` (others visible to the viewer), and the caller's own `mine`. Anonymous viewers get counts and public people only. Cacheable only without `Authorization`. |
| GET | `/v1/me/going?when=upcoming\|past` | user | `Page<GoingPlan>` (venue summary, my entry, `overlap` = people I follow going to the same place that day), soonest first. |
| GET | `/v1/hangouts?city&type&category&q&lat&lng&radiusKm&date&sort=popular\|distance\|going&cursor&limit&photo` | public | `Page<HangoutCard>`: places ranked by `popular` (default: popularity score + going counts), `distance` (needs `lat,lng`; ST_DWithin first) or `going` (most people going on `date`, default today). `photo=true` keeps only places with a real photo of their own (never a stand-in). `date` defaults to today in the city time zone. `going.friends` lists followed people going on that date. Signed in, `viewerGoing`/`viewerDate` say whether (and first when) the caller plans to be there on the card's date, or within the section's week or weekend on the home feed. Keyset/offset cursors as elsewhere. |
| POST | `/v1/plans` | user | unchanged; `PlanInput.options[].venueId` lets a "going" overlap become a Squad Plan (`plan_from_going` analytics). |

Home feed additions (provided to the feed through `Spi.HomeSectionProvider`, kind `hangouts` or `going`): time-of-day `moment-<code>` sections (see "Home feed"), `going-this-weekend` (places with the most people going Friday to Sunday), `friends-going-out` (signed in: places where people the viewer follows are going in the next 7 days), `your-plans-out` (signed in: the viewer's own upcoming entries with overlap), and `popular-hangouts`, `cafes-near-you`, `restaurants-near-you`, `parks-and-outdoors`, `nightlife-spots` (by popularity, or distance when coordinates are sent). These keep every city's home feed full on day one, before any organizer has listed an event.

## Over-the-air updates (self-hosted update server)

The app's update URL points at this API (`GET /v1/ota/manifest`), so updates need neither a store release nor an Expo plan. Implemented by the `ota` stream per the open Expo Updates protocol (v1/v0 manifest, code signing, rollback and "no update" directives); details and the publish tool are in `docs/irl/OTA.md` and `docs/irl/notes/ota.md`. Public GET `/v1/ota/manifest` and `/v1/ota/assets/{hash}`, authenticated admin POST `/v1/admin/ota/releases` (publishing), `GET /v1/admin/ota/releases`, `POST /v1/admin/ota/releases/{id}/rollback`.

### Home feed (`GET /v1/cities/{slug}/home`)

Anonymous works. Sections are omitted when empty; each holds at most 12 items (hero: 5; the category chips: all). Order and ids:

1. `featured` (hero): active `featured_slots` for the city, else the top ranked upcoming event (the top one with a real photo, when there is one).
2. `categories` (chips): all categories.
3. `moment-<code>` (kind `hangouts`): places for the time of day, from `irl.feed_moments` (enabled rows whose hours include the city's local hour; a row wraps past midnight when its start is after its end). Seeded: `morning` 05-11, `lunch` 11-16, `evening` 16-20, `night` 20-02.
4. `curated-suggestions` ("Ideas for you", no subtitle): only in a sparse city.
5. `happening-today`: starts today (city time zone), ordered by start time, then ranking.
6. `friends-interested` (signed in): events where people the viewer follows are going or interested.
7. `this-weekend`.
8. `new-this-week`: events published in the last 7 days that have not ended (suggestions excluded).
9. `popular-near-you`: popularity within `radiusKm` of `lat,lng` if given, else city-wide.
10. `trending`: highest saves + interested + shares in the last 72 hours.
11. `by-interest` (signed in): one `events` section per top 2 user interests (id `interest-<id>`).
12. `new-places`: places people or staff added in the last 7 days (bulk imports do not count).
13. `collections`: published curated collections.
14. `communities`: by member count, interest overlap boosted.
15. `plans` (signed in): `spontaneous-plans`: open `voting` plans in the city from people the viewer follows, or the viewer's own.
16. `venues`: recommended venues by upcoming count and proximity.

The places sections of "Places, hangouts and I'm going" sit between these.

* **Once each:** an event or place appears in one section only (an undated suggestion also counts as its venue); a later section fills up with its next candidates (the viewer's `your-plans-out` is never trimmed).
* **Real photos first:** in every section, items with a real photo (`cover.representative = false`) come before stand-ins and items without a photo; the viewer's own `your-plans-out` keeps date order.
* **Variety:** `variant` (0-15, else 400) rotates which items are shown. Within each photo group the strongest stays first and the rest are sampled from the next candidates, repeatably for the same city, variant and 4-hour slot of the city's day. Without `variant` the server uses one that changes every slot; `HomeFeed.variant` says which was used.
* **Caching:** anonymous requests without coordinates are cached on the server for `irl.home-cache-seconds` (60) per city, language and variant, and dropped after successful writes through content and admin endpoints.

`curatedOnly=true` and `suggestion` items fill the feed when the city has fewer than 3 confirmed upcoming events, and the client says "Curated suggestions".

### Ranking (rule based, explainable)

Candidates: published, public, not completed, `starts_at` within the next 60 days (or `suggestion`), same city, not from blocked users; at most 300 rows pulled with indexes, scored in Java.

```
score = 0.30 * interest   + 0.25 * proximity + 0.20 * timing + 0.15 * popularity + 0.10 * freshness
interest   = 1 if event category or an extra category is the category of one of the user's interests (else 0.4 if user saved/attended that category in the last 60 days, else 0)
proximity  = exp(-distanceKm / 15)            (0.5 when no coordinates)
timing     = 1 for today, 0.85 within 48 h, 0.7 this weekend, then exp(-daysAway / 14)
popularity = min(1, ln(1 + saves + 2*interested + 3*going + 2*shares) / ln(1 + 200))
freshness  = 1 for published < 3 days ago, decaying linearly to 0 over 30 days
```

`reasons` carries the top two contributors in the request language, for example "Matches your interest in Stand-up", "2.1 km away", "Happening today", "12 people are going", "3 people you follow are interested". Anonymous users get weights `0.35 proximity, 0.30 timing, 0.25 popularity, 0.10 freshness`.

### Event creation rules

* `confirmed` events require a start time in the future (past times only for admins importing history).
* Admin, moderator, and members of a **verified** organizer: published immediately. Everyone else: `visibility='public'` goes to `pending_review` (moderation queue); `visibility='unlisted'` publishes immediately but is not in feeds, search or sitemaps (link only).
* Slug: kebab-case title plus `-` plus 4 random base36 characters, unique per city, immutable.
* Duplicate detection: `dedupe_key = sha1(lower(title without punctuation) | date(starts_at in city tz) | venue_id or rounded location)`. A matching key in the same city blocks the create with 409 `duplicate` for non-admins; imports record `duplicate_count` and keep the first event.
* Location: from `venueId`, else `location` (required for non-venue events unless `suggestion`). Cities limit: the point must be within 3 x `radiusKm` of the city centre.
* Text is stored as plain text; clients render it as text (no HTML). URLs must be `https`.
* Counters (`interested_count`, `going_count`, `save_count`, `share_count`, `comment_count`) are maintained in the same transaction as the change.
* Status flow: `draft`/`pending_review` -> `published` -> `completed` (job, after `ends_at`, or 6 h after `starts_at` when no end) ; `published` -> `cancelled`; any -> `removed`; `pending_review` -> `rejected`.

## Communities

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/v1/communities?city&q&category` | public | `Page<CommunitySummary>`; private ones only for members. |
| GET | `/v1/communities/{id}` and `/v1/cities/{city}/communities/{slug}` | public | `CommunityDetail`. Private: members only (others 404). `status` (`active`, `pending_review`, `hidden`, `removed`) is sent only to the owner, moderators and staff; null for others. |
| POST | `/v1/communities` | user | `CommunityInput`. Creator is owner. Verified organizers and admins publish immediately; others `pending_review` for the first community, later ones publish (max 3 communities per user). |
| PATCH | `/v1/communities/{id}` | owner/mod | |
| PUT | `/v1/communities/{id}/membership` | user | Join; returns `{ role, status }` (`join_policy=approval` gives `pending`). DELETE leaves, 204 (the owner cannot leave without transferring). |
| GET | `/v1/communities/{id}/members?status=pending` | member/mod | `Page<CommunityMember>`; pending only for mods. |
| PUT | `/v1/communities/{id}/members/{userId}` | mod | `{ role?, status? }`. `status`: `active` approves a request or lifts a ban; `banned` bans; `removed` declines a join request or removes a member **without** banning (they may ask to join again; on a banned person it lifts the ban). Only the owner changes roles or acts on a moderator; the owner can't be changed; you can't ban or remove yourself (leave instead). 204. |
| GET/POST | `/v1/communities/{id}/posts` | member | `Page<CommunityPost>`; POST `{ body, imageId?, eventId? }`. |
| DELETE | `/v1/communities/{id}/posts/{postId}` | author/mod | Soft remove. `PUT`/`DELETE .../pin` mod (at most 3 pinned). |
| GET | `/v1/communities/{id}/events` | public | `Page<EventCard>`. `POST /v1/communities/{id}/events {eventId}` (mod) attaches an event, `DELETE .../events/{eventId}` detaches it. |
| POST | `/v1/communities/{id}/invitations` | member | `{ userIds, message? }` (max 20; closed or approval communities: mods only). Returns `{ invited, skipped }`. |
| GET | `/v1/communities/{id}/conversation` | member | `Conversation`. |

## Squad Plans

Voting is **approval voting**: each member can vote for any number of options; the most votes wins (ties resolved by the host when finalising).
`PlanSummary`, `PlanDetail` and `PlanPreview` carry `timeZone`, the IANA zone of the plan's city (null without a city); clients show plan times in it.

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/v1/plans` | user | `PlanInput` (options optional). Creator is host and member. Returns `PlanDetail`. Max 10 open plans per user. |
| GET | `/v1/plans/{id}` | member | `PlanDetail`. Non-members (including invitees) get the same for `invited`, else 404. |
| PATCH | `/v1/plans/{id}` | host | Title, description, time, joinPolicy, maxMembers, votingClosesAt (only while `voting`). |
| POST | `/v1/plans/{id}/options` | member | `PlanOptionInput`; max 8 options; members may add if the plan is `voting`. |
| DELETE | `/v1/plans/{id}/options/{optionId}` | host / option creator | Removes votes for it. Only while `voting`; after `votingClosesAt` only the host may. Options carry `createdBy` (members only). |
| PUT | `/v1/plans/{id}/votes` | member | `{ optionIds: Uuid[] }` replaces the caller's votes. Notifies the host once per voter per day (`plan_vote`). |
| POST | `/v1/plans/{id}/finalize` | host | `{ optionId }`; status `finalized`; copies option time to the plan if set; notifies members (`plan_finalized`); posts a system message. |
| POST | `/v1/plans/{id}/cancel` | host | Notifies members (`plan_cancelled`). |
| POST | `/v1/plans/{id}/complete` | host or job | After `starts_at`. |
| DELETE | `/v1/plans/{id}/membership` | member | Leave (host cannot leave a plan that has other members: cancel or hand over by finalising). |
| POST | `/v1/plans/{id}/invitations` | member | `{ userIds, message? }` (max 20, `invited_only` plans: host only). Creates `Invitation`s; returns `{ invited, skipped }`. |
| POST | `/v1/plans/{id}/share-token/rotate` | host | New share link; the old one stops working. Returns `PlanDetail`. |
| POST | `/v1/invitations/{id}/accept` and `/decline` | invitee | Accept joins the plan, event interest, or community. |
| GET | `/v1/plans/shared/{token}` | public | `PlanPreview`. |
| POST | `/v1/plans/shared/{token}/join` | user | Joins when `joinable`; returns `PlanDetail`. |
| GET | `/v1/plans/{id}/conversation` | member | `Conversation`. |

## Activity, messaging, safety

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/v1/notifications?unread=true` | user | `Page<AppNotification>` plus header `X-Unread-Count`. |
| GET | `/v1/notifications/unread-count` | user | `{ count }`. |
| POST | `/v1/notifications/read` | user | `{ ids?: Uuid[], all?: boolean }`. |
| GET | `/v1/conversations` | user | `Page<Conversation>` by last message. |
| POST | `/v1/conversations/dm` | user | `{ userId }`. Allowed unless blocked either way. Non-followers: max 5 new threads per day. |
| GET | `/v1/conversations/unread-count` | user | `{ count, conversations }` for the inbox badge: unread messages from others (at most 100 per conversation; deleted and blocked senders left out) and how many conversations have some. Muted chats are not counted. |
| GET | `/v1/conversations/{id}` | member | `Conversation`, the same shape as in the list; 404 if you can't read it. A member who has not opened a group chat yet is added to it, as when opening it from the event, plan or community. |
| GET | `/v1/conversations/{id}/messages?before=<id>&after=<id>&limit` | member | `{ items: Message[], hasMore }` ascending; clients poll with `after`. |
| POST | `/v1/conversations/{id}/messages` | member | `{ body, replyToId?, clientMsgId }` (idempotent on `clientMsgId`). |
| POST | `/v1/conversations/{id}/read` | member | `{ lastMessageId }`. |
| PUT | `/v1/conversations/{id}/mute` | member | `{ muted }`. |
| DELETE | `/v1/conversations/{id}/messages/{messageId}` | sender/mod | Soft delete. You can always remove your own; others' can be removed by community owners and moderators (community chat), the plan host (plan chat) and platform moderators (event chat), shown to clients as `Conversation.canModerate`. System messages can't be removed. |
| POST | `/v1/reports` | user | `ReportInput`. Same target twice while open: 409 `duplicate`. 204 otherwise. |
| PUT | `/v1/uploads/images` | user | Raw body, `Content-Type: image/jpeg` or `image/png`, at most 5 MB and 12 megapixels; magic bytes are checked, metadata (EXIF, GPS) stripped, re-encoded to three JPEG variants. Optional `?alt=`. Returns `ImageRef`. |
| POST | `/v1/analytics/events` | public | `AnalyticsBatch` (max 50 events). Unknown names ignored. 202. Optional acquisition fields `utmSource`, `utmMedium`, `utmCampaign` (letters, digits, spaces and `_.+~-`, 64 max) and `referrerHost` (a host, never a URL); anything else is dropped. |

Push: FCM data message `{ type, title, body, target }`. Pushes honour `Preferences.notifications`; one push per conversation per 5 minutes; no push for an action the recipient caused; reminders at 24 h and 2 h before (`day_before`, `two_hours`) for `going` (and `interested` at 24 h only).

## Admin (`/v1/admin/**`, role `mod` or `admin`; marked A when admin only)

| Method | Path | Notes |
|---|---|---|
| GET | `/v1/admin/overview` | counts and the open queues (events pending, reports open, organizer requests). |
| GET | `/v1/admin/users?q&status&role` | `Page<AdminUserRow>`. `POST /v1/admin/users/{id}/suspend\|restore` (`{reason}`), `PUT /v1/admin/users/{id}/role` **A**. |
| GET | `/v1/admin/events?status&q&city&source` | `Page<AdminEventRow>`. `POST /v1/admin/events/{id}/approve\|reject\|remove\|restore` (`{reason}`), `PATCH /v1/admin/events/{id}`. |
| POST/GET/DELETE | `/v1/admin/featured` | `{ cityId, eventId, startsAt, endsAt, position }`. |
| GET | `/v1/admin/duplicates?city` | `DuplicateGroup[]`; `POST /v1/admin/events/{id}/merge {intoId}` moves attendees/saves/comments, marks `duplicate_of`, removes. |
| GET | `/v1/admin/venues?status`, `POST /v1/admin/venues/{id}/approve\|hide` | |
| GET | `/v1/admin/organizers?status=pending` | `Page<AdminOrganizerRow>`; `POST /v1/admin/organizers/{id}/verify\|reject` (`{note}`) updates notification `organizer_verified` / `organizer_rejected`. |
| GET | `/v1/admin/communities?status`, `POST /v1/admin/communities/{id}/approve\|hide\|remove` | |
| GET | `/v1/admin/reports?status=open&targetType` | `Page<AdminReport>`. `POST /v1/admin/reports/{id}/resolve` `{ action: 'dismiss' \| 'hide' \| 'remove' \| 'warn' \| 'suspend', note }` records a `moderation_actions` row and an `audit_log` entry. |
| GET/POST/PATCH | `/v1/admin/cities` | **A**. Status, centre, radius, time zone, currency, `intro` per language. A city goes live by `status='live'`. Its country must exist and be enabled; time zone, currency and locale default to the country's. Returns `AdminCity` (`intro` in the request language plus `intros`). |
| GET/POST/PATCH | `/v1/admin/countries`, `/v1/admin/countries/{code}` | **A**. `Country` (`code` ISO 3166-1, `names` with at least `en`, `currency`, `defaultTimezone`, `languages`, `status`). Hiding needs its cities hidden first. |
| GET/POST/PATCH | `/v1/admin/sources` | `EventSourceRow` (with `cityId`, `termsUrl`, `refreshIntervalMinutes`); a source with `permission_status != 'permitted'` cannot be enabled (database constraint). |
| POST | `/v1/admin/imports/csv?sourceId&cityId&dryRun=true` | Body `text/csv`; header columns: `title,description,category,starts_at,ends_at,venue,address,lat,lng,price_min,price_max,currency,booking_url,organizer,external_id,image_url`. Dry run reports without writing. Returns `ImportResult`. Imported rows publish only when the source is `permitted` and `kind` is csv/partner/editorial; `image_url` is ignored (images are uploaded separately so licences are clear). |
| GET/POST | `/v1/admin/collections` | Curated collections of events/venues/communities. |
| GET | `/v1/admin/analytics?from&to&city` | `AnalyticsSummary`. |
| GET | `/v1/admin/audit?limit` | Recent `audit_log` rows. |

## Admin endpoint details (as implemented)

* `GET /v1/admin/overview` returns `AdminOverview` (counts and open queues).
* Extra endpoints: `PATCH /v1/admin/venues/{id}` (`{name?, venueType?}`), `PATCH /v1/admin/featured/{id}`, `GET|PATCH|DELETE /v1/admin/collections/{id}`, `GET|DELETE /v1/admin/sources/{id}`, `GET /v1/admin/sources/{id}/runs`. Lists are paginated (`Page<T>`), including cities, sources, featured, collections, duplicates and audit. `GET /v1/admin/audit` filters by `action` (exact, or a prefix ending in `.`), `actor`, `targetType`.
* `POST /v1/admin/reports/{id}/resolve` takes `{action, note}`; for `warn` the note is the message the person receives (required), otherwise internal.
* Sources whose `permissionStatus` is not `permitted` can never be enabled (409), whatever their kind.
* CSV import: the header is row 1; non-fatal warnings start with `Warning:`; unknown or repeated columns are refused (400); `title`, `category`, `starts_at` are required; over the limits 413; only admins import past events; unknown venues with coordinates are created `pending_review`; `dryRun=true` runs everything and rolls back.
* Analytics ingest keeps the first 50 events; only invalid JSON (400), bad bearer token (401) and the rate limit (429) fail. Summary and organizer days are UTC; the last 7 days come from raw rows, older ones from rollups. `range` is clamped to today, at most 366 days.
* `GET /v1/organizers/{id}/analytics?days=30` (1 to 365) is for members of that organizer only.
* Reports honour `Idempotency-Key`; 404 covers every target the reporter may not see.

## Jobs (inside the JVM, `@Scheduled`, safe to run on more than one instance)

Every minute: due reminders and plan voting deadlines. Every 15 minutes: mark ended events `completed`. Hourly: purge expired email codes, refresh-token families, idempotency keys (24 h) and old notifications. Nightly (02:10 UTC): analytics rollup into `analytics_daily`, delete raw `analytics_events` older than `irl.analytics-retention-days` (default 60; raw rows dominate database size at scale, see docs/irl/COSTS.md), hard-delete accounts anonymised more than 30 days ago. `irl.jobs.enabled=false` switches the schedule off on an instance.

## Demo and curated data

* `irl.demo-data.enabled=true` (default **false**, true in the `dev` and e2e profiles) inserts clearly named sample users, venues, events, communities and plans with `confidence='demo'` and `event_sources.kind='demo'`. Clients show a "Sample" label and never present them as real events.
* `data/curated/` holds the production-safe curated suggestions (public landmarks and outdoor places, no dates, no prices) that an admin imports with the CSV tool.
