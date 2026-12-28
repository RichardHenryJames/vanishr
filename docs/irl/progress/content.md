# Content stream progress

Owner: content (`data/**`, `docs/irl/CONTENT.md`, this file).

## Status log

* Instance 1 (cancelled): read the rules; created `data/tools` (sharp installed, `lib.mjs`, `search-commons.mjs`, `contact-sheets.mjs`, Bengaluru-only `slots.json`),
  ran Commons searches into `data/tools/cache/` (API responses only). No photos, manifest, CSVs, verify scripts or docs existed when it stopped.
  Known bug left behind: `contact-sheets.mjs` built bad thumbnail URLs (the API `url` carries a `?utm_...` suffix), so no contact sheet was produced.
* Instance 2 (resume; scope is now all 8 metros): inspected `data/`, confirmed the above, added `data/tools/.gitignore` (cache and node_modules are not committed).
  Plan: (1) fix tools and widen `slots.json` to 12 categories + 8 metros, (2) search + contact sheets + visual selection (`selection.json`),
  (3) build photos + manifest + ATTRIBUTION.md + `verify-photos.mjs`, (4) curated EN CSVs from `places-source.mjs` with Nominatim coordinates + `verify-curated.mjs`,
  (5) Hindi CSV, (6) `docs/irl/CONTENT.md`, final verification and report.
* Done so far (instance 2): `data/tools/places/<city>.json` (the curated source: EN + HI text, Nominatim query, category, kind, photo slot) written for all 8 metros (112 places);
  `cities.mjs`, `geocode.mjs` (Nominatim, cached in `cache/`), `slots.json` rewritten (12 category slots + 103 place slots), `search-commons.mjs`/`contact-sheets.mjs` rewritten.
  Lesson: CirrusSearch operators `filetype:`/`filew:` return nothing on Commons, so resolution/licence filtering is done in code, not in the query.
  Lesson 2: Commons full-text search often answers HTTP 200 with `cirrussearch-too-busy-error` (the first runs cached those as empty results; `lib.getJson` now never caches
  API errors). Candidates now come from the English Wikipedia article images + Wikidata main image + Commons category (`slots-wp.json`, `wp:`/`cat:` queries); text search only with `--text`.
  Running (background, can be re-run safely, everything is cached): `node search-commons.mjs` -> `cache/search-all.txt`.
  Geocoding done (`node geocode.mjs`, results in `cache/geocode.json`; all 112 places resolved inside their radii; some queries were reworded because Nominatim is picky;
  Sidi Saiyyed Mosque and VV Puram Food Street and DakshinaChitra were replaced by Sarkhej Roza, Church Street and nothing (Chennai has 14 anyway) because OSM has no named feature for them).
  Tools written, not yet run: `build-photos.mjs`, `verify-photos.mjs`, `build-curated.mjs`, `verify-curated.mjs`, `probe-nominatim.mjs`.
  Next: contact sheets + visual picks into `data/tools/selection.json`, then `build-photos.mjs`, `build-curated.mjs`, verify scripts, docs.
