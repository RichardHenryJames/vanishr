# Place datasets

The `*.jsonl.gz` files in this folder are extracts of [OpenStreetMap](https://www.openstreetmap.org/copyright), downloaded through the
Overpass API and reduced to a fixed list of tags.

**© OpenStreetMap contributors.** They are made available under the
[Open Database Licence (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). If you use or share them, credit OpenStreetMap
contributors and keep any derived database under the same licence.

One file per city: a `meta` line (city, centre, radius, fetch time), then one OSM object per line, then one `area` line per
neighbourhood (used to name the locality of places without an address).

`cities.json` is the city registry: countries (names, currency, time zone, languages) and cities (slug, names, centre, radius,
status, postcode prefixes, introduction). The fetcher, the curated-data tools and the places import all read it, and the import
creates a city (and its country) that the database does not have yet.

**Adding a city is data only:** add it to `cities.json`, optionally write `data/tools/places/<slug>.json`, then run
`node data/tools/onboard.mjs <slug>`.

`corrections.csv` holds hand-checked fixes, `city,place,fix,value`, each place an OpenStreetMap id or `name:<name>`.
`same-as` merges a place listed twice into the one in `value` (events, visits and photo move; the extra listing is hidden),
`closed` hides a place that no longer exists, and `type` sets its venue type. Every start applies what is still outstanding.

How to load and refresh them: [docs/irl/PLACES.md](../../docs/irl/PLACES.md).
