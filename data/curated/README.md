# Curated suggestions

These files hold **curated suggestions**: real, public, well-known places and always-accessible spots that are worth a visit in each launch metro
(Bengaluru, Mumbai, Delhi NCR, Hyderabad, Pune, Chennai, Kolkata, Ahmedabad). They are **not events**:

* no dates, no prices, no opening hours, no tickets, no promotion, no claims about any business;
* every row is loaded as `confidence = 'suggestion'` (clients label it "Curated suggestion") and never as a confirmed or demo event;
* they exist so that a city is never empty on day one, and so that the "I'm going" and hangout flows have a real place to point at.

| File | Content |
|---|---|
| `<city>-suggestions.csv` | One file per metro (`blr`, `bom`, `del`, `hyd`, `pnq`, `maa`, `ccu`, `amd`), about 14 rows each |
| `all-suggestions.csv` | The eight files concatenated (same header, the `city` column tells them apart) |
| `suggestions.hi.csv` | Hindi descriptions for every row (`city,title,description_hi`), written natively, not translated word for word |

Columns of the English files, in this order:
`city,title,description,category,venue,address,locality,lat,lng,kind,image_file,attribution,source_note`.
The exact rules for every column are in [../../docs/irl/CONTENT.md](../../docs/irl/CONTENT.md) (section "CSV schema").

## How an admin imports them

The data model is: one **venue** (public place, coordinates, address) plus one `suggestion` event per row with **no date**, shown to users as a
"Curated suggestion". Loading is done by the discovery stream's curated import (`irl-api/.../ingest`, see `docs/irl/API.md` "Demo and curated data"),
which an admin runs from the admin area; it must:

1. read the `<city>-suggestions.csv` for the chosen city (or `all-suggestions.csv`, where the `city` column routes each row);
2. upsert on `city` + `title` (re-importing updates, never duplicates) and store `confidence = 'suggestion'`, `starts_at = null`;
3. copy `image_file` from `data/photos/` into the media store together with `attribution` (display rule: see CONTENT.md);
4. merge the Hindi text from `suggestions.hi.csv` by `city` + `title`.

Note that the generic admin CSV importer (`POST /v1/admin/imports/csv`) has a different header (it is for dated events: `starts_at`, prices, booking URLs),
so these files are **not** meant to be fed to it unchanged.

## Checking and rebuilding

```powershell
cd data\tools
npm install            # first time only (installs sharp)
node verify-curated.mjs   # header, UTF-8, quoting, categories, coordinates and radii, no dates/prices/hours/URLs, lengths, image files, Hindi parity
node verify-photos.mjs
```

The CSVs are generated from `data/tools/places/<city>.json` (the editable source, English + Hindi text) by `node build-curated.mjs`;
edit the JSON, then rebuild, never hand-edit the CSVs. Coordinates come from OpenStreetMap Nominatim: **Coordinates © OpenStreetMap contributors (ODbL)**.
