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

* Instance 3 (resume, 28 Dec ~21:25): found `selection.json` partly filled (8 of 12 categories, 11 places), candidates cached for all 115 slots
  (0 candidates: dagdusheth-ganpati, pataleshwar-caves, marble-palace, kolkata-maidan, jama-masjid-ahmedabad, modhera-sun-temple),
  and `data/curated/*.csv` already generated once (to be regenerated after photos exist). Continuing with visual picks (`node pick.mjs <slot> <idx,...>`).
* Instance 4 (resume, 28 Dec ~22:56): `selection.json` had 141 picks in 104 slots and `build-photos.mjs` had already run at 22:16 (141 photos, 40.3 MB; every metro >= 10,
  categories >= 3 except music-concerts = 2). `docs/irl/CONTENT.md` written except section 8. Now: add a music photo, review all built photos on contact sheets and
  drop weak ones, rebuild, `build-curated.mjs`, verify scripts, CONTENT section 8, report.
* Instance 5 (resume, 28 Dec ~23:15): instance 4 had written `review-photos.mjs` (contact sheets `cache/sheets/final-1..8.jpg` of the built photos),
  added `search-commons.mjs --only-text`, and was looking for better comedy/music candidates (`cache/sheets/r-comedy.jpg`, `r-music.jpg`). Continuing there.
  Text pools exist: `cache/candidates/{comedy,music-concerts,nightlife,art-culture,networking,free-activities}-text.json` (pick with `<pool>:<idx>`).
  Visual review of `final-*.jpg`, to fix: art-culture-02 (watermark), nightlife-03 (brand logos), free-activities (4x same building), workshops 02/03 near-duplicates,
  music-concerts only 2.
* Instance 6 (29 Dec): DONE. Reviewed all photos; removed a watermarked photo, a government banner, ad banners, two school buildings labelled as colleges,
  a named artist's concert, a photo taken where signs forbid photography and near-duplicates; added Indian and clearer replacements (139 photos, 38.7 MB).
  Fixed wrong coordinates (Nandi Hills, Bannerghatta, Pulicat, Sajnekhali), address noise and three Hindi agreement errors. Rebuilt CSVs; both verify scripts pass;
  CONTENT.md section 8 written. Nothing else is pending.
