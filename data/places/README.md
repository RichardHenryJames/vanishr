# Place datasets

The `*.jsonl.gz` files in this folder are extracts of [OpenStreetMap](https://www.openstreetmap.org/copyright), downloaded through the
Overpass API and reduced to a fixed list of tags.

**© OpenStreetMap contributors.** They are made available under the
[Open Database Licence (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). If you use or share them, credit OpenStreetMap
contributors and keep any derived database under the same licence.

One file per city: a `meta` line (city, centre, radius, fetch time), then one OSM object per line.
How to load and refresh them: [docs/irl/PLACES.md](../../docs/irl/PLACES.md).
