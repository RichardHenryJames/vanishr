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

## How they are imported

The data model is: one **venue** (public place, coordinates, address) plus one `suggestion` event per row with **no date**, shown to users as a
"Curated suggestion". The backend's `CuratedSuggestionLoader` (`irl-api/.../ingest`) does it at startup when `IRL_CURATED_AUTOLOAD=true`
(see `docs/irl/DEPLOYMENT.md`):

1. it reads every `*.csv` here (the `city` column routes each row);
2. it is safe to run again: rows are matched by city, venue and title, and venues also by name within 250 m;
3. `image_file` is copied from `data/photos/` into the media store with `attribution` (display rule: see CONTENT.md);
4. the Hindi text from `suggestions.hi.csv` is merged by `city` + `title`.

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
