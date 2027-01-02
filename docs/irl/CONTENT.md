# IRL Around: content pack (photos and curated suggestions)

Owner: the `content` stream (`data/**`, this file, `docs/irl/progress/content.md`). Everything here is **production-safe**: no invented events, dates, prices, opening
hours or claims about a business. See ARCHITECTURE.md section 7 and CONTRIBUTING.md rule 4.

## 1. What exists

| Path | What |
|---|---|
| `data/photos/*.jpg`, `manifest.json`, `ATTRIBUTION.md` | Real, openly licensed photographs (mostly Wikimedia Commons) for the 12 categories, each kind of venue, well-known places in the 8 launch metros and imported places that have their own photo |
| `data/curated/<city>-suggestions.csv`, `all-suggestions.csv`, `suggestions.hi.csv`, `README.md` | Curated place suggestions (no dates) in English plus Hindi text |
| `data/tools/` | Scripts that build and verify the above (own `package.json`, `sharp` only; `cache/` and `node_modules/` are git-ignored) |

Counts, sizes and coverage at the time of writing are in section 8.

## 2. Sources and licences

| Source | Used for | Licence and how it is respected |
|---|---|---|
| [Wikimedia Commons](https://commons.wikimedia.org/) (API, descriptive User-Agent `IRLAround-contentprep/1.0 (repo owner contact via GitHub RichardHenryJames)`, at most 1 request per second, responses cached) | Photographs | Only files whose `extmetadata` says CC0, Public domain, CC BY 2.0/3.0/4.0 or CC BY-SA 2.0/3.0/4.0 (`LicenseShortName`), which allow commercial reuse and redistribution with attribution. The licence is verified from the file's own metadata at selection time and again by `build-photos.mjs` and `verify-photos.mjs --online`. |
| [Flickr](https://www.flickr.com/), searched through the [Openverse API](https://api.openverse.org/) (free registered key, kept outside the repo) | Photographs of named businesses (cafes, restaurants, bars, shops) | Only CC BY, CC BY-SA, CC0 or public-domain photos that name the place and its city, checked by eye to be that exact place. Added with `add-flickr.mjs`; credited on the credits page like Commons photos. |
| [OpenStreetMap Nominatim](https://nominatim.openstreetmap.org/) (same User-Agent, 1 request per second, cached) | Latitude/longitude and address parts of the curated places | ODbL. Every row carries `source_note = "Coordinates © OpenStreetMap contributors (ODbL)"`; `© OpenStreetMap contributors` is credited on the credits page and the map (PLACES.md section 1). |
| Own text | Descriptions (English) and Hindi descriptions | Written for this project; no text is copied from Wikipedia, Commons or any site. |

Rejected on purpose: NC, ND, GFDL-only, unknown or "fair use" licences; watermarked files; logos; recognisable close-ups of individuals; children; private interiors.
Nothing is scraped; only the public APIs above are called, with the limits they publish. Photos from Google Maps, review or delivery apps,
business websites or social media are never copied: they belong to their owners, whatever their visibility.

## 3. Photos

### 3.1 Files

* `data/photos/<slug>-<nn>.jpg`, `<slug>` is a category id (`music-concerts`, `nightlife`, `food-cafes`, `comedy`, `sports-fitness`, `tech-startups`,
  `art-culture`, `travel-outdoors`, `workshops`, `networking`, `college-events`, `free-activities`), `type-<venue type>` (`type-cafe`, `type-lake`...),
  a place slug (`gateway-of-india`, `india-gate`, `charminar`...), `osm-<wikidata id>`, or `osm-<n|w|r><osm id>` for a hand-picked photo.
* JPEG, at most 1600 px on the long edge (at least 1200), mozjpeg quality 72-78, at most 450 KB, metadata stripped (`data/tools/encode.mjs`).
  Category and type photos are cut to 3:2; places keep their shape.

Which picture a screen shows, in order: the item's own photo (organiser upload, or the oldest visible visitor photo of a place), the exact photo of that place
(`place-osm`), otherwise a representative photo of its venue type or category, which the apps label "Representative image". So nothing is ever
blank, and an upload replaces the stand-in without any admin work. `place-osm` photos come from `place-photos.mjs`: the Wikidata image of an imported place
(unsuitable ones are listed in `REJECTED` there) or a reviewed Commons pick in `osm-picks.json`. Everything is loaded at startup by `StockPhotoLoader`; a photo removed from the manifest
(or replaced by a new file) leaves the pools and the places on the next start, and empty place covers are filled again (start with
`IRL_CURATED_AUTOLOAD=true` to refill curated places). Visitors' uploads are never touched.

**A real photograph of the actual place always comes first** (owner, 2 January 2027). Search Wikimedia Commons (and Wikipedia, Wikidata and
OpenStreetMap photo tags) and Flickr Creative Commons before generating anything; a photo must be of that exact place or outlet.

AI-generated pictures are a last resort (owner, 1 and 2 January 2027): only when no free, high-quality photo exists. A category, a kind of
place, or a named business (cafe, restaurant, bar, theatre, sports venue...) may have one; public sites (parks, monuments, museums, markets...)
only ever get real photos. A named place's picture shows the activity, the food or a detail, never a façade or a landmark, with no text or
logos, and it is not labelled. **No face is ever visible** (owner, 2 January 2027: generated faces come out wrong), not even a small or blurred
one: people appear only as hands or strictly from behind, and only a few of them. It must pass as an ordinary photograph someone took there:
anything glossy, symmetrical, cloned or render-like ("looks AI") is rejected. Ask for an unedited phone snapshot of one or two simple
objects (flat light, no warm glow or bokeh, never a whole room, stage or view), with a subject no other place uses. Every generated picture is
checked by eye for this before it ships, and a place whose picture fails twice gets none: no picture is better than a doubtful one. Mark the
entry `ai: true`, `attributionText: null`, `license: "own"`, `author: "IRL Around"` and record `model` and `prompt`.
`verify-photos.mjs` enforces the fields and refuses the same picture (or a near copy) on two places.

### 3.2 `manifest.json` schema

An array; each element:

| Field | Type | Meaning |
|---|---|---|
| `file` | string | File name inside `data/photos/` |
| `kind` | `"category"` \| `"type"` \| `"place"` \| `"place-osm"` | What the photo illustrates |
| `category` | string \| null | One of the 12 category ids when `kind = "category"`, else `null` |
| `type` | string | Venue type id when `kind = "type"` |
| `place` | string \| null | Place slug when `kind = "place"`, else `null` |
| `osmRef` | string | `node/123` etc. when `kind = "place-osm"` |
| `pools` | string[] | Extra representative pools (the `other` type also fills `default`) |
| `city` | city slug \| null | Metro of a place photo, `null` for category photos |
| `subject` | string | Human name of the subject ("Charminar") |
| `alt` | string | English alt text describing the image |
| `width`, `height` | number | Pixels of the stored file |
| `dominantColor` | `#rrggbb` | Dominant colour (for blur-up placeholders and card tints) |
| `sourceUrl` | string | Commons file page (the canonical source) |
| `author` | string | Photographer as stated on Commons |
| `license`, `licenseUrl` | string | e.g. `CC BY-SA 4.0` and its deed URL |
| `attributionText` | string | Display-ready credit, e.g. `Photo: Jane Doe / CC BY-SA 4.0 / Wikimedia Commons` |
| `retrievedAt` | `YYYY-MM-DD` | Day the file was fetched |
| `sha256` | hex | Hash of the stored file (integrity) |
| `quality`, `crop` | number, `[l, t, w, h]` | JPEG quality used (72+); the optional crop, as fractions of the source |

`ATTRIBUTION.md` is generated from the manifest and lists every file, author, licence and source link.

### 3.3 Attribution display rule (mandatory)

Screens show **no** photo credit or source tag (owner, 2 January 2027). The credits page (web `/credits`, linked from the footer and the app's
About screen) lists every third-party photo with its author, licence and source (`GET /v1/credits/photos`), which CC BY and CC BY-SA accept as
reasonable attribution. Backend: store `author`, `license`, `licenseUrl` and `sourceUrl` with the media row; library photos are served without them
(visitor uploads keep "@user"). Do not add a watermark or claim a third-party photo as our own.

### 3.4 Refreshing or extending

```powershell
cd data\tools
npm install                                   # once
# 1. add or edit slots in slots.json (id, kind, city, subject, queries; "cat:Some Commons category" or a text search)
node search-commons.mjs <slot-id> ...         # candidates -> cache/candidates/<slot>.json (licence and size filtered, best first)
node contact-sheets.mjs --from=0 --per=8 <slot-id> [<slot-id>]   # numbered sheets in cache/sheets/ to look at
# 2. record the chosen file titles with a short alt text in selection.json: { "<slot-id>": [ { "title": "File:...", "alt": "..." } ] }
#    optional per pick: "author" (when the Commons Artist field is unusable), "crop": [left, top, width, height] as fractions (portrait sources)
node build-photos.mjs                         # re-verifies licences, downloads, re-encodes, writes manifest.json + ATTRIBUTION.md
# curated places in bulk: node pick.mjs --places list.json   ([{ "city", "place": "<curated title>", "title": "File:..." }]; adds slots and picks)
# other places: add "node/123": { "title": "File:...", "name", "why" } to osm-picks.json
node place-photos.mjs --current               # keeps the current Wikidata set plus osm-picks.json; without flags it adds every Wikidata image
node review-photos.mjs                        # sheets of the built photos in cache/sheets/final-<n>.jpg; look for watermarks and banners
node verify-photos.mjs --online               # files, sizes, hashes, licences (also re-checked on Commons)
node build-curated.mjs; node verify-curated.mjs
```

Every file is judged by eye on a contact sheet before it is selected (sharp, well exposed, no watermark, no identifiable face close-ups, no logos). Re-run the
`--online` check before each release: a Commons file can be re-licensed or deleted.

## 4. Curated suggestions

### 4.1 What they are

A suggestion is a real, public, currently operating place: a landmark, park, lake, market, museum, restaurant, cafe, bar, mall or
similar, or a nearby day-trip nature spot (`kind = outdoor`, within 120 km and never more than 3 times the city radius). It has
**no date, no price, no hours** and is never promoted.
The backend loads it as a venue plus an event with `confidence = 'suggestion'`; clients label it "Curated suggestion".

How it is loaded (`irl-api/.../ingest/CuratedSuggestionLoader`): with `IRL_CURATED_AUTOLOAD=true` (see DEPLOYMENT.md) every `*.csv` in `data/curated`
is read at startup, with photos from `data/photos`. `all-suggestions.csv` and the city files hold the same rows; loading both is harmless because rows are
matched by city, venue and title. The loader stores `attribution` (the photo credit) on the venue and the media, and does not store `source_note`, so the
app must show the OpenStreetMap credit itself.

Demo vs suggestion vs confirmed:

| Confidence | Meaning | Source | Shown as |
|---|---|---|---|
| `demo` | Invented sample (people, events, plans) so the app can be demonstrated | Demo seeders, only when `irl.demo-data.enabled=true` | "Sample" |
| `suggestion` | Real place or idea without a confirmed date | `data/curated/*.csv`, admins | "Curated suggestion" |
| `confirmed` | A real dated event given by an organizer, an admin or a permitted feed | Organizers, CSV from a permitted source | normal event |

### 4.2 CSV schema (`<city>-suggestions.csv`, `all-suggestions.csv`)

UTF-8 without BOM, comma separated, `\n` line ends, RFC 4180 quoting (cells containing a comma, quote or newline are double-quoted with `""` escapes), one header row:

`city,title,description,category,venue,address,locality,lat,lng,kind,type,image_file,attribution,source_note`

| Column | Rule |
|---|---|
| `city` | City slug from `data/places/cities.json` (matches `irl.cities.slug`) |
| `title` | Place name, unique per city (also the key used by `suggestions.hi.csv`) |
| `description` | Own wording, up to 3 factual sentences, 60 to 400 characters; no dates, years, prices, hours, URLs or digits (except "16th-century") |
| `category` | One of the 12 category ids; the loaded venue is listed under it in Explore |
| `venue` | Name of the venue: the OpenStreetMap name when it names the same place (so that the places import merges with it), else the title without a parenthetical. Do not rename published venues: the loader matches them by name within 250 m |
| `address` | Street-level address assembled from OpenStreetMap address parts (falls back to `locality, City`); municipal zone or ward names and PIN codes from another postal zone are left out |
| `locality` | Neighbourhood or town |
| `lat`, `lng` | Decimal degrees, 5 places, from OpenStreetMap (or Wikidata); landmarks and venues lie within the city's `radius_km`, `outdoor` within `min(120, 3 x radius_km)` of the `irl.cities` centre |
| `kind` | `landmark` (public place in the city), `outdoor` (day trip or nature spot), `venue` (restaurant, museum or similar) |
| `type` | Venue type id from `irl.venue_types`, e.g. `market`, `museum`, `brewery`. The loader skips rows with unknown ids |
| `image_file` | File name in `data/photos/` (a photo of that place), or empty |
| `attribution` | Exactly the `attributionText` of that photo in the manifest, or empty |
| `source_note` | `Coordinates © OpenStreetMap contributors (ODbL)` or `Coordinates from Wikidata (CC0)`, then optionally `; Wikidata Q…` and `; Commons File:…` (the place's Wikidata picture, a lead for the photo tools) |

Without a `city` value the row goes to the first live city.

`suggestions.hi.csv`: `city,title,description_hi`, one row per English row, written natively in Devanagari (no Latin letters, digits or URLs).

### 4.3 Refreshing or extending

The editable source is `data/tools/places/<city>.json`: `title`, search name(s) `q`, `category`, `type`, `kind` (optional,
by default from the type; `outdoor` for day trips), `locality`, `en`, `hi`, and optionally `venue`, `photo` (slot) and a
pinned `osm` (`node/123`) or `wikidata` (`Q123`) reference. Add only places that are verifiably real and still operating.
Check them against recent news now and then: remove a closed or moved place here and add a `closed` row with its OpenStreetMap id to
`data/places/corrections.csv`, so the live database hides it too.

```powershell
cd data\tools
node geocode.mjs [city ...]    # pinned reference, then the city's OSM dataset, then Nominatim; writes geocoded/<city>.json; --refresh re-resolves
node probe-nominatim.mjs <city> "query"   # try other spellings when a place is not found
node probe-wikidata.mjs "query"           # for places OpenStreetMap does not map yet
node build-curated.mjs         # writes all CSVs
node verify-curated.mjs
```

Review the "To review" list geocode prints (not found, weak matches, closures recorded on Wikidata, moved places) and pin the
right object, or drop the place. A new city: `node onboard.mjs <slug>` runs the download, `geocode`, `build` and `verify`.

## 5. Verification scripts

* `node verify-photos.mjs [--online]`: every manifest entry has an existing JPEG with the stated dimensions, a size limit, sha256, an allowed licence, a licence URL,
  a non-empty author, an `attributionText` that names author, licence and source, an entry in `ATTRIBUTION.md`; no stray files; no metadata; every category has at least 3 images and every metro at least 6.
* `node verify-curated.mjs`: header, UTF-8 and BOM, RFC 4180 quoting, cell counts, category, type and kind ids, coordinates and radii, forbidden content (dates, years, prices, hours, URLs, digits, promotion),
  unique titles and venues per city, at least 12 rows per curated city, description lengths, image files and attributions against the manifest, `all-suggestions.csv` equals the concatenation, Hindi parity and script.

Both exit with a non-zero code on any problem.

## 6. Legal caveats that could not be fully resolved

* **Personality and privacy rights.** CC licences cover copyright only. Photos with identifiable people may still raise personality or privacy rights in some jurisdictions. We chose images accordingly:
  landmarks, scenery and objects, and only wide crowd shots at public events; no recognisable close-ups, no children, no private interiors. This was judged by eye and cannot be proven automatically;
  an owner/lawyer should be aware, and a takedown path (delete the file and its manifest row, re-run `build-photos.mjs`) exists.
* **Trademarks and buildings.** Some landmarks and artworks may carry trademark or (in rare cases) architect's rights; photos are used editorially to identify the place, not as endorsement. Freedom of panorama in India covers public buildings and sculptures.
* **Commons metadata can be wrong.** We rely on the uploader's licence statement and on Commons' own review; `--online` re-check catches later changes but not a false claim made at upload.
* **ODbL for coordinates and addresses.** Share-alike applies to derived *databases*: if the app publishes these CSVs or a derivative database, it must keep the OSM attribution and offer the same terms. The photos' CC BY-SA files must also be shared under the same licence if modified; we only resize and re-encode.
* **Descriptions are facts in our words**, written from general knowledge. They contain nothing time-sensitive, but a human editor should re-read them before launch in a new country.

## 7. Hindi

Text is written natively (see "How Hindi is written" in the engineering notes and CONTRIBUTING rule 8): natural sentence order, common Hindi words, place names in Devanagari
where established, no word-for-word translation. A native speaker should still skim it before launch.

## 8. Current content (1 January 2027)

### Photos

778 files, 204.7 MB: 41 category covers, 93 kind-of-place (type) photos, 430 photos of curated places and 214 photos of exact OpenStreetMap places.
Every file is at most 450 KB and 1600 px. Licences: CC BY-SA 4.0 (340), CC BY-SA 3.0 (231), CC BY 2.0 (47), CC BY 3.0 (44), CC BY 4.0 (39),
CC BY-SA 2.0 (35), CC0 (23), Public domain (19).

| Category | Photos | Category | Photos |
|---|---|---|---|
| music-concerts | 3 | art-culture | 4 |
| nightlife | 3 | travel-outdoors | 4 |
| food-cafes | 4 | workshops | 4 |
| comedy | 3 | networking | 4 |
| sports-fitness | 3 | college-events | 3 |
| tech-startups | 3 | free-activities | 3 |

| Metro | Place photos | Exact OSM photos | Suggestions | Suggestions with a photo |
|---|---|---|---|---|
| Bengaluru | 60 | 17 | 129 | 57 |
| Mumbai | 61 | 39 | 129 | 59 |
| Delhi NCR | 59 | 57 | 139 | 57 |
| Hyderabad | 50 | 19 | 106 | 50 |
| Pune | 45 | 15 | 102 | 45 |
| Chennai | 51 | 22 | 102 | 51 |
| Kolkata | 56 | 32 | 102 | 55 |
| Ahmedabad | 33 | 13 | 71 | 33 |
| Ranchi | 15 | 0 | 60 | 15 |

("Suggestions with a photo" is the result of `build-curated.mjs` with this manifest.)

CSV rows: 9 city files, `all-suggestions.csv` 940, `suggestions.hi.csv` 940.

Suggestions by category: art-culture 202, free-activities 121, travel-outdoors 121, food-cafes 108, sports-fitness 72, music-concerts 59, nightlife 56,
workshops 49, networking 48, tech-startups 44, comedy 33, college-events 27. College events are campuses known for public student festivals.

### Weak coverage

* Some stand-ins were taken outside India. Only generic interiors, stages, crowds and objects remain from abroad (parts of music-concerts, nightlife, comedy and
  several venue types); anything showing a foreign landscape or a country-specific scene was replaced.
* A few place photos are older (Pataleshwar 2008, Karnala 2007) because no better free photo was found.
* St. Mary's Basilica is a square crop of a portrait photo, so it shows the tower rather than the whole church.
* Commons has very little for small businesses: nightlife (1 of 56), networking (0 of 48), tech-startups (0 of 44), comedy (3 of 33),
  workshops (9 of 49) and food-cafes (18 of 108) mostly show labelled stand-ins.
* OpenStreetMap maps few small comedy rooms, pottery studios and startup hubs (and, in Ahmedabad, a dry city, no bars), so
  comedy, workshops and tech are thin outside the biggest metros; Ranchi has no verifiable comedy venue.

### Verification (1 January 2027)

```
verify-photos --online : online licence re-check done for 778 files; verify-photos: OK
verify-curated         : 940 rows in 9 cities, 422 with a photo, 940 Hindi rows; verify-curated: OK (after build-curated.mjs)
```

Every suggestion was resolved to an OpenStreetMap object or a Wikidata item (those it could not be were dropped). The places
import and the curated loader were run against a PostGIS database: a second start creates and updates nothing.

### To check before launch

* Identifiable people at a distance in some pictures (performers, dancers, a museum speaker, artisans, students, meetup and conference audiences): confirm the personality-rights position.
* Licences are what the Commons uploader states; re-run `--online` before each release.
