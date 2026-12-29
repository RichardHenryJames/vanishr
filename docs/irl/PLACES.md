# Places and "I'm going"

Code: `irl-api/src/main/java/app/irlaround/api/places` (API, home sections, demo data) and `places/osm` (importer).
Contract: [API.md](API.md), "Places, hangouts and I'm going". Migration: `V1400__places.sql`.

## 1. Source, licence and attribution

Places come from [OpenStreetMap](https://www.openstreetmap.org) (OSM), downloaded through the Overpass API. OSM data is
licensed under the [Open Database Licence (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

Rules:

1. **Credit is required wherever an imported place is shown** (card, detail page, map, share page): `© OpenStreetMap contributors`,
   linked to <https://www.openstreetmap.org/copyright>. The text is stored in `venues.attribution` and returned as `attribution`
   in place responses. Clients must show it, not hide it behind a tap on a screen that never mentions it.
2. **Share-alike applies to the database, not to the app.** `data/places/*.jsonl.gz` (and the test fixture
   `irl-api/src/test/resources/places/overpass-blr-sample.json`) are extracts of OSM, published here under ODbL
   (see [data/places/README.md](../../data/places/README.md)). If the place table, with our cleaning or edits, is ever offered to
   others as a database, or served in bulk, it must be offered under ODbL too.
3. People's data ("I'm going" entries, follows, accounts) is kept in separate tables that only refer to a place by id.
4. Do not copy facts from Google Maps, Zomato or similar into these rows; their terms forbid it and it would taint the dataset.

This is an engineering summary, not legal advice. Have it checked before launch (see section 11).

## 2. What is downloaded

`scripts/import-places-fetch.mjs` asks Overpass for **named** objects within the city radius (`irl.cities.center`, `radius_km`), in
12 small queries per city, one after another, with `[timeout:180]`, a 3 s pause, retry with backoff, the User-Agent
`IRLAround-places/1.0 (RichardHenryJames repo)` and a raw response cache in `.irl-local/overpass-cache` (never committed).
A query that keeps failing is repeated as four tiles. If any group still fails, nothing is written for that city.

Only a fixed list of tags is saved. **Phone numbers, email addresses and operator contacts are never written to disk**, and anything that
looks like one inside a name or description is removed again by the importer.

Each dataset is a gzip of JSON lines: a `meta` line (city, centre, radius, time, attribution, licence) and one OSM object per line.
The files are complete (no caps), about 1.2 MB in total for the eight metros.

## 3. Mapping

The first matching rule wins, in this order: `amenity`, `craft`, `leisure`, `natural`, `tourism`, `historic`, `shop`.

| OSM tags | Venue type | Category | Kind | Cap group (per city) |
|---|---|---|---|---|
| `amenity=restaurant` | restaurant | food-cafes | venue | 600 |
| `amenity=cafe` | cafe | food-cafes | venue | 400 |
| `amenity=bar` | bar | nightlife | venue | 250 shared by nightlife |
| `amenity=pub`, `biergarten` | pub (brewery if `microbrewery=yes`) | nightlife | venue | nightlife |
| `craft=brewery` | brewery | nightlife | venue | nightlife |
| `amenity=nightclub` | nightclub | nightlife | venue | nightlife |
| `amenity=fast_food` | fast_food (street_food if the cuisine says so: chaat, pani puri, vada pav ...) | food-cafes | venue | 150 shared by quick bites |
| `amenity=food_court`, `ice_cream`; `shop=ice_cream`, `bakery` | food_court, dessert | food-cafes | venue | quick bites |
| `leisure=park`, `garden` | park, garden | free-activities | outdoor | 150 shared by parks |
| `leisure=nature_reserve` | trail | travel-outdoors | outdoor | 100 |
| `natural=beach`; `natural=water` + `water=lake/reservoir` | beach, lake | travel-outdoors | outdoor | 100 each |
| `tourism=viewpoint` | viewpoint | travel-outdoors | outdoor | 100 |
| `tourism=museum`; `tourism=gallery`, `amenity=arts_centre` | museum, art_gallery | art-culture | venue | 100 each |
| `amenity=theatre`, `cinema` | theatre, cinema | art-culture | venue | 100 each |
| `historic=fort/monument/castle/archaeological_site` | heritage | art-culture | landmark | 100 |
| `amenity=marketplace`; `shop=mall` | market, mall | free-activities | venue | 100 each |
| `leisure=bowling_alley` | bowling | sports-fitness | venue | 100 |
| `leisure=amusement_arcade/miniature_golf/trampoline_park` | arcade | sports-fitness | venue | 100 |
| `leisure=sports_centre`, `stadium` | sports_venue | sports-fitness | venue | 100 |
| `leisure=water_park`; `tourism=zoo/theme_park/aquarium` | amusement | travel-outdoors | venue | 100 |
| `shop=books` | bookstore | networking | venue | 100 |
| `amenity=coworking_space` | coworking | tech-startups | venue | 100 |
| `tourism=attraction` (nothing above matched; statues and plaques left out) | heritage if it has `historic`, else other | art-culture / none | landmark | 100 |

Anything else is ignored, including `historic=memorial` on its own (mostly statues and plaques, not places to go).

### Cleaning

* A name is required: `name:en`, else `name`. The local or Hindi name is kept in `description`.
* Coordinates must be valid and inside the city radius (250 m tolerance).
* Skipped: `disused`, `abandoned`, `demolished`, `razed`, `access=private` or `no`.
* Control and invisible characters, emails, phone numbers and links are removed from text. `website` is kept only if it is https.
* Duplicates: the same normalised name within 60 m is one place (the better described one wins).
* `locality` comes from `addr:*`; otherwise from the nearest imported place within 1.5 km that has one; otherwise empty.
  `address` is only built when OSM has a street or house.
* Slug: name plus 4 characters derived from the OSM id, so it is stable and unique in the city.
* Every row: `source='osm'`, `osm_ref='node/1' | 'way/2' | 'relation/3'`, `confidence='confirmed'` (OSM contributors recorded that
  it exists; we have not checked that it is open today), `attribution`, `status='active'`.

## 4. Popularity

There is no visitor data yet, so popularity measures how well OSM describes a place (well described usually means well known).

```
richness   = 0.35 wikidata or wikipedia + 0.10 website + 0.05 opening_hours + 0.05 cuisine + 0.10 brand
           + 0.02 each: stars/rating, outdoor_seating, wheelchair, internet_access, reservation
           + 0.01 per tag (at most 15)
score      = min(1, richness + 0.2 * typeWeight)          decides who survives the cap
popularity = 0.7 * percentile of score within (city, type) + 0.3 * typeWeight       stored, 0 to 1
```

Type weights: mall, amusement 0.70; museum, park, lake, beach, market 0.60; restaurant, cafe, viewpoint, brewery, cinema,
theatre 0.50; heritage, bar, pub, nightclub, art_gallery, garden 0.45; trail, bowling, arcade, street_food 0.40; sports_venue, bookstore,
dessert, food_court 0.35; coworking, fast_food, activity_centre 0.30; other 0.25.

Known bias: chains score well (brand, website), and places nobody has described score low however good they are. The caps keep about
2,500 places in the largest city so the 1 GiB server stays fast.

## 5. Loading and refreshing

```powershell
# report only, nothing written
.\scripts\import-places.ps1 -City all -DryRun
# load the committed datasets (safe to repeat)
.\scripts\import-places.ps1 -City all
# refresh: download again, then load
.\scripts\import-places.ps1 -City all -Fetch -Refresh
# a new city (it must exist in irl.cities with the same slug)
.\scripts\import-places.ps1 -City goi -Fetch -Latitude 15.4909 -Longitude 73.8278 -RadiusKm 30
```

The database is `IRL_DATABASE_URL` / `IRL_DATABASE_USER` / `IRL_DATABASE_PASSWORD`, by default the `irl-dev.ps1` database.
The application can also load at start-up with `--irl.places.import=<slug|all|a,b>` (`--irl.places.dry-run=true`,
`--irl.places.data-dir=...`, `--irl.places.exit=true`). Each city is one transaction and prints a summary.

Suggested refresh: every one to three months. Look at the `-DryRun` summary first.

What a refresh does:

| Situation | Result |
|---|---|
| New place in OSM | created |
| Changed in OSM | updated |
| **A person edited the row** (content differs from what the importer wrote, `import_hash`) | text, type and position are never overwritten; only popularity and timestamps |
| **An admin hid the place** | left hidden |
| Missing from OSM (or pushed out by the cap) once | counted |
| Missing twice in a row | `status='hidden'`, unless it has upcoming events or future going entries |
| Listed again after the importer hid it | shown again |
| Dataset has fewer than half the places already live | the "missing" step is skipped (looks like a partial download) |

## 6. "I'm going": the privacy model in plain words

Saying "I'm going to this place on this date" tells people where you will be, so it starts cautious.

**You choose who can see each plan.**

| Choice | Who sees your name | Counted in "N going" |
|---|---|---|
| Friends (the default; `followers` in the API) | people who follow you and whom you follow back | yes |
| Public (you have to pick it) | anyone, even without signing in; if your profile is not public, only your friends | yes |
| Private | nobody but you | yes |

* If you block someone, or they block you, neither of you sees the other.
* The number "N going" includes everybody, so a very small number can suggest someone is there without saying who.
* Only public places from the list can be chosen. There is no way to share a home address or a live location.
* Dates run from today to 60 days ahead, in the city's own time zone. A time of day (morning, afternoon, evening, late night) is
  optional; an exact time is never asked for.
* A short note (140 characters) is shown only to you (it appears in your own entry and your data export).
* Past plans are visible only to you for 90 days, then deleted. Deleting your account deletes all of them at once, and the
  notifications that announced them.
* You can change or remove a plan at any time. Notifications already sent are not recalled by removing a plan.

**Who gets notified.** When you share a plan that is not private, your friends may be told ("Aanya is going to Toit on Saturday"); for a
public plan, all your followers. At most 3 such messages per person per day. A recipient who already plans the same place and day is told
"You are both going. Make it a plan?" (at most 5 a day). Each plan is announced once, to at most 500 people. Private plans are never announced.

**Limits against abuse.** 10 places per day, plans on at most 30 different future days, 60 changes per hour. Accounts are 18+ (checked
at sign-up). Anyone seen in a list can be reported or blocked from their profile.

**Residual risk, to say honestly:** a follower you accepted can see where you plan to be. Public plans can be seen, and collected, by
strangers. Clients should say so where "Public" is chosen.

## 7. API notes

* `PUT`, `DELETE`, `GET /v1/venues/{id}/going`, `GET /v1/me/going`, `GET /v1/hangouts`: see API.md.
* "The next 30 days" limit is implemented as at most 30 different future dates with entries.
* In `VenueGoing.days`, `friends` holds up to 6 followed people; up to 12 more visible people are in `people`.
* Hangouts `popular` ranks `popularity + 0.12 * ln(1 + people going on the date)`; `going` lists only places with someone going;
  `distance` needs `lat`/`lng` and searches `radiusKm` (default 10, maximum 100). Paging is by offset cursor, up to 10,000 places.
* `going.count` is the number of distinct active people for the date (or for the range on home cards, where `date` is null).

## 8. Home sections

| Position | Id | Contents |
|---|---|---|
| 150 | `friends-going-out` | signed in: where people you follow are going in the next 7 days |
| 350 | `going-this-weekend` | most people going Friday to Sunday |
| 450 | `your-plans-out` | signed in: your upcoming plans (kind `going`) |
| 650 | `popular-hangouts` | most popular, at most 3 of one type |
| 750-753 | `cafes-near-you`, `restaurants-near-you`, `parks-and-outdoors`, `nightlife-spots` | nearest within 8 km when coordinates are sent and at least 4 are found, else most popular |

At most 12 items each; empty sections are left out. Titles are written separately in English and Hindi.

## 9. What clients must do

1. Show the OSM credit (section 1) wherever a place with `attribution` appears.
2. Label `representative` pictures "Representative image"; draw the branded card (type colour and icon) only when there is no image.
3. Show the visibility of a plan before it is saved, with "Followers" preselected (or the person's own default), and explain
   "Private" (counted, never named) and "Public" (strangers can see you).
4. Show dates in the city's time zone (`VenueGoing.timezone`).
5. Put no ads on the going or visibility screens.
6. Treat opening hours as unverified ("as listed on OpenStreetMap").

## 10. Demo data and personal data

With `irl.demo-data.enabled=true`, `GoingDemoSeeder` (order 65) gives the `demo.*` users plans over the next 14 days. Their notes start
with `[demo]`; `reset()` removes only rows of demo users. Never enable it in production.

`PlacesData` erases and exports `venue_visits`; `GoingPurgeJob` deletes old entries nightly.

## 11. Caveats before launch

* Legal review of the ODbL obligations (section 1) and of the privacy wording (section 6).
* OSM can be wrong, out of date or vandalised; there is no verification of opening state. Provide a "report this place" path.
* Coverage differs a lot by city (Ahmedabad and Kolkata have far fewer places than Bengaluru), and most places have no locality.
* Overpass is a free shared service: keep refreshes occasional. A production-scale refresh should use a regional extract instead.

## 12. Performance

See [notes/places.md](notes/places.md) for the measurements and query plans at 25,000 places.
