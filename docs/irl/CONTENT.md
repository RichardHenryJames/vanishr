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
| [OpenStreetMap Nominatim](https://nominatim.openstreetmap.org/) (same User-Agent, 1 request per second, cached) | Latitude/longitude and address parts of the curated places | ODbL. Every row carries `source_note = "Coordinates © OpenStreetMap contributors (ODbL)"`; the app must show `© OpenStreetMap contributors` where OSM-derived data appears (API.md "Places"). |
| Own text | Descriptions (English) and Hindi descriptions | Written for this project; no text is copied from Wikipedia, Commons or any site. |

Rejected on purpose: NC, ND, GFDL-only, unknown or "fair use" licences; watermarked files; logos; recognisable close-ups of individuals; children; private interiors.
Nothing is scraped; only the two public APIs above are called, with the limits they publish.

## 3. Photos

### 3.1 Files

* `data/photos/<slug>-<nn>.jpg`, `<slug>` is a category id (`music-concerts`, `nightlife`, `food-cafes`, `comedy`, `sports-fitness`, `tech-startups`,
  `art-culture`, `travel-outdoors`, `workshops`, `networking`, `college-events`, `free-activities`), `type-<venue type>` (`type-cafe`, `type-lake`...),
  a place slug (`gateway-of-india`, `india-gate`, `charminar`...) or `osm-<wikidata id>`.
* Landscape JPEG, metadata stripped. Category and type photos are 1200x800, aiming for 120 KB; places are at most 200 KB.

Which picture a screen shows, in order: the item's own photo (organiser upload, or the oldest visible visitor photo of a place), the exact photo of that place
(`place-osm`, from Wikidata), otherwise a representative photo of its venue type or category, which the apps label "Representative image". So nothing is ever
blank, and an upload replaces the stand-in without any admin work. `place-osm` photos come from `place-photos.mjs` (only for imported places whose OpenStreetMap
entry links to Wikidata; bad ones are listed in `REJECTED` there). Everything is loaded at startup by `StockPhotoLoader`; a photo removed from the manifest
leaves the pools on the next start. AI-generated images are not used; if ever needed, mark the entry `ai: true` with `attributionText: null`.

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
| `city` | `blr` `bom` `del` `hyd` `pnq` `maa` `ccu` `amd` \| null | Metro of a place photo, `null` for category photos |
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

`ATTRIBUTION.md` is generated from the manifest and lists every file, author, licence and source link.

### 3.3 Attribution display rule (mandatory)

Wherever one of these photos is shown, the app shows its `attributionText` next to the image or, for list cards and heroes where space is tight, on the
detail page of the place/event, and that text links to `ATTRIBUTION.md` (published with the web app at the "Photo credits" page). Backend: store `attributionText`,
`license`, `licenseUrl` and `sourceUrl` with the media row; never serve the photo without them. CC BY and CC BY-SA require this; CC0 and public domain do not, but we show it anyway for uniformity.
Do not crop out or overlay the credit. Do not add a watermark or claim the photo as our own.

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
node place-photos.mjs --only=cache\osm-refs.txt   # exact photos for imported places (file: one "node/123" per line)
node review-photos.mjs                        # sheets of the built photos in cache/sheets/final-<n>.jpg; look for watermarks and banners
node verify-photos.mjs --online               # files, sizes, hashes, licences (also re-checked on Commons)
node build-curated.mjs; node verify-curated.mjs
```

Every file is judged by eye on a contact sheet before it is selected (sharp, well exposed, no watermark, no identifiable face close-ups, no logos). Re-run the
`--online` check before each release: a Commons file can be re-licensed or deleted.

## 4. Curated suggestions

### 4.1 What they are

A suggestion is a real, public, well-known place that is always there (landmark, park, lake, market, museum, heritage site, promenade, viewpoint) or a nearby day-trip
nature spot (`kind = outdoor`, within 120 km and never more than 3 times the city radius). It has **no date, no price, no hours** and is never promoted.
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

`city,title,description,category,venue,address,locality,lat,lng,kind,image_file,attribution,source_note`

| Column | Rule |
|---|---|
| `city` | City code: `blr`, `bom`, `del`, `hyd`, `pnq`, `maa`, `ccu`, `amd` (matches `irl.cities.slug`) |
| `title` | Place name, unique per city (also the key used by `suggestions.hi.csv`) |
| `description` | Own wording, 2 to 3 factual sentences, 60 to 400 characters; no dates, years, prices, hours, URLs or digits (except "16th-century") |
| `category` | One of the 12 category ids |
| `venue` | Name of the venue to create (the title without a parenthetical) |
| `address` | Street-level address assembled from OpenStreetMap address parts (falls back to `locality, City`); municipal zone or ward names and PIN codes from another postal zone are left out |
| `locality` | Neighbourhood or town |
| `lat`, `lng` | Decimal degrees, 5 places, from Nominatim; landmarks and venues lie within the city's `radius_km`, `outdoor` within `min(120, 3 x radius_km)` of the `irl.cities` centre |
| `kind` | `landmark` (public place in the city), `outdoor` (day trip or nature spot), `venue` (museum or similar institution) |
| `image_file` | File name in `data/photos/` (a photo of that place), or empty |
| `attribution` | Exactly the `attributionText` of that photo in the manifest, or empty |
| `source_note` | Always `Coordinates © OpenStreetMap contributors (ODbL)` |

`suggestions.hi.csv`: `city,title,description_hi`, one row per English row, written natively in Devanagari (no Latin letters, digits or URLs).

### 4.3 Refreshing or extending

The editable source is `data/tools/places/<city>.json` (`title`, Nominatim query `q`, `category`, `kind`, `locality`, `photo` slot, `en`, `hi`).

```powershell
cd data\tools
node geocode.mjs <city>        # Nominatim, 1 request/second, cached; rejects points outside the radius and prefers the place itself over nearby shops/stops
node probe-nominatim.mjs <city> "query"   # try other spellings when a place is not found
node build-curated.mjs         # writes all CSVs
node verify-curated.mjs
```

Nominatim is picky: plain names usually work ("Qutub Minar"), long comma-separated queries often return nothing. Check the printed table: the first column of distance must be plausible.

## 5. Verification scripts

* `node verify-photos.mjs [--online]`: every manifest entry has an existing JPEG with the stated dimensions, a size limit, sha256, an allowed licence, a licence URL,
  a non-empty author, an `attributionText` that names author, licence and source, an entry in `ATTRIBUTION.md`; no stray files; no metadata; every category has at least 3 images and every metro at least 6.
* `node verify-curated.mjs`: header, UTF-8 and BOM, RFC 4180 quoting, cell counts, category ids and kinds, coordinates and radii, forbidden content (dates, years, prices, hours, URLs, digits, promotion),
  unique titles per city, description lengths, image files and attributions against the manifest, `all-suggestions.csv` equals the concatenation, Hindi parity and script.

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

## 8. Current content (30 December 2026)

### Photos

488 files, 72.5 MB: 43 category covers, 98 kind-of-place (type) photos, 120 photos of curated places and 227 photos of exact OpenStreetMap places.
Category and type files are at most 133 KB, curated places at most 200 KB, OpenStreetMap places at most 235 KB.
Licences: CC BY-SA 4.0 (217), CC BY-SA 3.0 (148), CC BY 2.0 (30), CC BY 3.0 (29), CC BY-SA 2.0 (23), CC BY 4.0 (20), Public domain (11), CC0 (10).

| Category | Photos | Category | Photos |
|---|---|---|---|
| music-concerts | 3 | art-culture | 4 |
| nightlife | 4 | travel-outdoors | 4 |
| food-cafes | 4 | workshops | 4 |
| comedy | 3 | networking | 4 |
| sports-fitness | 3 | college-events | 3 |
| tech-startups | 3 | free-activities | 4 |

| Metro | Place photos | Places pictured | Suggestions | Suggestions with a photo |
|---|---|---|---|---|
| Bengaluru | 17 | 15 | 14 | 14 |
| Mumbai | 16 | 16 | 14 | 14 |
| Delhi NCR | 16 | 14 | 14 | 14 |
| Hyderabad | 14 | 14 | 14 | 14 |
| Pune | 14 | 14 | 14 | 14 |
| Chennai | 14 | 14 | 14 | 14 |
| Kolkata | 15 | 15 | 14 | 14 |
| Ahmedabad | 14 | 14 | 14 | 14 |

CSV rows: 8 city files of 14 rows each, `all-suggestions.csv` 112, `suggestions.hi.csv` 112.

Suggestions by category: art-culture 62, travel-outdoors 25, free-activities 20, food-cafes 4, sports-fitness 1. The other seven categories have none, on
purpose: they are mostly about events, and nothing is invented.

### Weak coverage

* Some stand-ins were taken outside India. Only generic interiors, stages, crowds and objects remain from abroad (parts of music-concerts, nightlife, comedy and
  several venue types); anything showing a foreign landscape or a country-specific scene was replaced.
* A few place photos are older (Pataleshwar 2008, Karnala 2007) because no better free photo was found.
* St. Mary's Basilica is a square crop of a portrait photo, so it shows the tower rather than the whole church.

### Verification (30 December 2026)

```
verify-photos --online : online licence re-check done for 488 files; photos: 488 files, 72.5 MB; verify-photos: OK
verify-curated         : 112 rows in 8 cities, 112 with a photo, 112 Hindi rows; verify-curated: OK
```

The CSVs were checked against `CuratedSuggestionLoader` by reading it (header names, category ids, coordinate limit of 3 x radius, `*.hi.csv` columns),
not by running the backend.

### To check before launch

* Identifiable people at a distance in some pictures (performers, dancers, a museum speaker, artisans, students, meetup and conference audiences): confirm the personality-rights position.
* Licences are what the Commons uploader states; re-run `--online` before each release.
