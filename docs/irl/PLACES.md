# Places and "I'm going"

Code: `irl-api/src/main/java/app/irlaround/api/places` (API, home sections, demo data) and `places/osm` (importer).
Contract: [API.md](API.md), "Places, hangouts and I'm going". Migration: `V1400__places.sql`.

## 1. Source, licence and attribution

Places come from [OpenStreetMap](https://www.openstreetmap.org) (OSM), downloaded through the Overpass API. OSM data is
licensed under the [Open Database Licence (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

Rules:

1. **Credit OpenStreetMap on the credits page and the map**, never on cards or place pages (owner decision, 2 January 2027:
   no third-party credit or tag is shown next to content). The credits page (web `/credits`) says `© OpenStreetMap contributors`
   with a link to <https://www.openstreetmap.org/copyright>; every map shows the same credit for five seconds, then folds it into
   an ⓘ that opens it again (allowed by the OSMF attribution guidelines). The text stays in `venues.attribution`, but place
   responses return `attribution: null`.
2. **Share-alike applies to the database, not to the app.** `data/places/*.jsonl.gz` (and the test fixture
   `irl-api/src/test/resources/places/overpass-blr-sample.json`) are extracts of OSM, published here under ODbL
   (see [data/places/README.md](../../data/places/README.md)). If the place table, with our cleaning or edits, is ever offered to
   others as a database, or served in bulk, it must be offered under ODbL too.
3. People's data ("I'm going" entries, follows, accounts) is kept in separate tables that only refer to a place by id.
4. Do not copy facts from Google Maps, Zomato or similar into these rows; their terms forbid it and it would taint the dataset.

This is an engineering summary, not legal advice. Have it checked before launch (see section 11).

## 2. What is downloaded

`scripts/import-places-fetch.mjs` asks Overpass for **named** objects within the city radius. The cities (centre and radius) are the
entries of [`data/places/cities.json`](../../data/places/cities.json). It runs small queries one after another (restaurants, cafes,
quick bites, nightlife, parks, outdoors, culture, heritage, notable places of worship, shopping, activities, attractions, books and
coworking, neighbourhood names), with `[timeout:180]`, a 3 s pause, retry with backoff, the User-Agent
`IRLAround-places/1.0 (RichardHenryJames repo)` and a raw response cache in `.irl-local/overpass-cache` (never committed).
A query that keeps failing is repeated as four tiles. If any group still fails, nothing is written for that city.

Only a fixed list of tags is saved. **Phone numbers, email addresses and operator contacts are never written to disk**, and anything that
looks like one inside a name or description is removed again by the importer.

Each dataset is a gzip of JSON lines: a `meta` line (city, centre, radius, time, attribution, licence), one OSM object per line
(ways and relations with their bounding box) and one `area` line per neighbourhood (`place=suburb`, `quarter`, `village` ...).
The files are complete (no caps), about 1.6 MB in total for the nine cities.

## 3. Mapping

The first matching rule wins, in this order: `amenity`, `craft`, `leisure`, water and nature, `tourism`, `historic`, `shop`.
One tag is not trusted on its own; the name and other tags decide too.

| OSM tags | Venue type | Category | Kind | Cap group (per city) |
|---|---|---|---|---|
| `amenity=restaurant`, `cafe`, `fast_food` | brewery if it brews (`microbrewery`, `craft=brewery`, a brewery name); dessert for sweet and ice-cream shops; cafe for a coffee-only "restaurant"; street_food for chaat and street-food fast food; else restaurant, cafe, fast_food | food-cafes (brewery: nightlife) | venue | restaurants 1200, cafes 800, quick bites 500 |
| `amenity=food_court`, `ice_cream`; `shop=ice_cream`, `bakery`, `pastry`, `confectionery` | food_court, dessert | food-cafes | venue | quick bites |
| `amenity=bar`, `pub`, `biergarten`, `nightclub`; `craft=brewery` | bar, pub, nightclub, brewery; liquor shops tagged as bars are left out | nightlife | venue | nightlife 400 |
| `leisure=park`, `garden` | park, garden | free-activities | outdoor | parks 400, gardens 200 |
| `leisure=nature_reserve`, waterfalls, national parks, protected nature | trail | travel-outdoors | outdoor | 200 |
| `natural=beach`; `natural=water` that is a lake or reservoir, or has a lake name | beach, lake | travel-outdoors | outdoor | 200 each |
| `tourism=viewpoint` | viewpoint | travel-outdoors | outdoor | 200 |
| `tourism=museum`; `tourism=gallery`, `amenity=arts_centre` | museum, art_gallery | art-culture | venue | 200 each |
| `amenity=theatre`, `cinema` | theatre (cinema when the name says so), cinema | art-culture | venue | 200 each |
| comedy venues: theatre, arts centre, bar, pub, nightclub, cafe or restaurant named "comedy club/theatre/store..." or `theatre:genre=comedy` | comedy_club | comedy | venue | 200 |
| `amenity=music_venue` | live_music | music-concerts | venue | 200 |
| `historic=fort/monument/temple/tomb/stepwell/palace ...`; places of worship known beyond the neighbourhood (Wikidata, Wikipedia, `historic`, attraction) | heritage (statues and plaques left out) | art-culture | landmark | 300 |
| `amenity=marketplace`; `shop=mall` | market, mall | free-activities | venue | 200 each |
| `leisure=bowling_alley`; `amusement_arcade`, `miniature_golf`, `trampoline_park` | bowling, arcade | sports-fitness | venue | 200 each |
| `leisure=sports_centre`, `stadium`; karting, paintball, escape games, hackerspaces | sports_venue; activity_centre | sports-fitness; workshops | venue | 200 each |
| `leisure=water_park`; `tourism=zoo/theme_park/aquarium` | amusement | travel-outdoors | venue | 200 |
| `shop=books`; `amenity=coworking_space` | bookstore; coworking | networking; tech-startups | venue | 200 each |
| `tourism=attraction` (nothing above matched) | by name: museum, amusement, heritage, viewpoint, lake, trail, garden or street_food; else other; road junctions, offices and the like are left out | | | |

Anything else is ignored, including `historic=memorial` on its own (mostly statues and plaques, not places to go).

### Cleaning

* A name is required: `name:en`, else `name`. The local or Hindi name is kept in `description`.
* Coordinates must be valid and inside the city radius (250 m tolerance).
* Skipped: `disused`, `abandoned`, `demolished`, `razed`, `access=private` or `no`, `opening_hours=closed` and names that say closed.
* Skipped as not worth meeting at: generic names ("BBMP Park", "Auditorium 2"), tiny parks, gardens, lakes and malls (by bounding
  box), office "tech parks", housing-society lawns, shops tagged as malls, markets or bookshops, gyms tagged as sports venues and
  college auditoriums. Places with a Wikidata or Wikipedia link are kept.
* Control and invisible characters, emails, phone numbers and links are removed from text. `website` is kept only if it is https.
* Duplicates: the same name ignoring case, accents, plurals, "the", spacing and bracketed asides, or one name plus descriptive words
  ("Koshy's Restaurant") of the same kind, within 60 m (shops), 200 m (venues) or 400 m (parks, lakes, sights), or inside the other's outline.
  The better described one wins.
* `locality` comes from `addr:*`, else the neighbourhood the place is in (from the `area` lines), else the nearest place within
  1.5 km that has one. `address` is only built when OSM has a street or house.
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
theatre 0.50; heritage, bar, pub, nightclub, art_gallery, garden, comedy_club, live_music 0.45; trail, bowling, arcade, street_food 0.40;
sports_venue, bookstore, dessert, food_court 0.35; coworking, fast_food, activity_centre 0.30; other 0.25.

Known bias: chains score well (brand, website), and places nobody has described score low however good they are. The caps keep about
4,400 places in the largest city so the 1 GiB server stays fast.

## 5. Loading and refreshing

```powershell
# report only, nothing written
.\scripts\import-places.ps1 -City all -DryRun
# load the committed datasets (safe to repeat)
.\scripts\import-places.ps1 -City all
# refresh: download again, then load
.\scripts\import-places.ps1 -City all -Fetch -Refresh
# a new city: add it to data/places/cities.json (the import creates it, and its country), then
node data\tools\onboard.mjs goi            # download, then curated list (data/tools/places/goi.json, optional)
.\scripts\import-places.ps1 -City goi
```

The database is `IRL_DATABASE_URL` / `IRL_DATABASE_USER` / `IRL_DATABASE_PASSWORD`, by default the `irl-dev.ps1` database.
The application can also load at start-up with `--irl.places.import=<slug|all|a,b>` (`--irl.places.dry-run=true`,
`--irl.places.data-dir=...`, `--irl.places.exit=true`). Each city is one transaction and prints a summary. A city already in the
database is never changed by `cities.json`; admins own it.

Suggested refresh: every one to three months. Look at the `-DryRun` summary first.

**Curated categories.** A curated suggestion also puts its venue in its category (database trigger, V1801), so a theatre with
stand-up nights is listed under comedy in Explore; a venue only the curated lists know starts with popularity 0.6 so it is not
ranked after every unrated place. The import keeps those categories and does not treat them as an edit by a person.

What a refresh does:

| Situation | Result |
|---|---|
| New place in OSM | created |
| Same place as a curated or admin venue | not created: that venue takes the OSM reference and popularity, keeping its content; an earlier imported copy is hidden unless people have plans there |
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

1. Credit OpenStreetMap only as in section 1 (credits page and map), never next to a place.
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
* Coverage differs a lot by city (Ranchi, Ahmedabad and Kolkata have far fewer places than Bengaluru), and many places have no street address.
* Overpass is a free shared service: keep refreshes occasional. A production-scale refresh should use a regional extract instead.

## 12. Performance

See [notes/places.md](notes/places.md) for the measurements and query plans at 25,000 places.
