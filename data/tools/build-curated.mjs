// Build data/curated/*.csv from data/tools/places/<city>.json, the resolved coordinates in geocoded/<city>.json and
// data/photos/manifest.json. Offline and deterministic.
// Usage: node build-curated.mjs      (run geocode.mjs first; run build-photos.mjs first if photos changed)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DATA_DIR } from './lib.mjs';
import { CITIES, curatedCities, loadPlaces, geocodedFile, allowedKm, haversineKm } from './cities.mjs';
import { similarity } from './names.mjs';

const OUT = path.join(DATA_DIR, 'curated');
const COLUMNS = ['city', 'title', 'description', 'category', 'venue', 'address', 'locality', 'lat', 'lng', 'kind', 'type', 'image_file', 'attribution', 'source_note'];
const SOURCE_NOTE = 'Coordinates © OpenStreetMap contributors (ODbL)';
const WIKIDATA_NOTE = 'Coordinates from Wikidata (CC0)';

const manifest = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'photos', 'manifest.json'), 'utf8'));
const placePhotos = manifest.filter((m) => m.kind === 'place');
const photoByPlace = new Map();
for (const m of placePhotos) if (!photoByPlace.has(m.place)) photoByPlace.set(m.place, m);

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvLine = (cells) => cells.map(csvCell).join(',');

// Municipal zones, wards and revenue divisions are not how people describe a place.
const ADMIN_AREA = /\b(zone|ward|municipal corporation|metropolitan area|tehsil|block|division)\b|taluka|mandal/i;

// Street-level address from the OpenStreetMap record; falls back to "<locality>, <city>" when OSM has no road.
function addressOf(a, locality, city) {
  const road = /^(pathway|footway)$/i.test(a.road ?? '') ? '' : a.road;
  const area = [a.suburb, a.neighbourhood, a.city_district, a.quarter].find((v) => v && !ADMIN_AREA.test(v)) || locality;
  const town = [a.city, a.town, a.village, a.county].find((v) => v && !ADMIN_AREA.test(v)) || city.name;
  // OSM sometimes carries a PIN code from another state.
  const postcode = city.postcodePrefixes?.some((p) => a.postcode?.startsWith(p)) ? a.postcode : '';
  const parts = [road, area, town, postcode].filter(Boolean);
  const uniq = parts.filter((p, i) => parts.indexOf(p) === i);
  return uniq.length >= 2 ? uniq.join(', ') : `${locality}, ${city.name}`;
}

const names = (p) => [p.title.replace(/\s*\(.*?\)/g, ''), ...(p.title.match(/\((.*?)\)/)?.slice(1) ?? []), ...[].concat(p.q ?? []).map((q) => q.split(',')[0])];

/** The OpenStreetMap objects of a city's dataset: these are the places the import can create. */
function datasetRefs(code) {
  const file = path.join(DATA_DIR, 'places', `${code}.jsonl.gz`);
  if (!fs.existsSync(file)) return new Set();
  return new Set(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').split('\n').filter(Boolean)
    .map((l) => JSON.parse(l)).filter((e) => e.type).map((e) => `${e.type}/${e.id}`));
}

// The loader and the places import meet at one venue when the names agree (ignoring case). So a place the import knows takes
// the import's name (capitalised); others take the mapped name only when it names the same place.
function venueName(p, g, inDataset) {
  if (p.venue) return p.venue;
  const title = p.title.replace(/\s*\(.*?\)/g, '');
  const mapped = g.name?.replace(/\s*\(.*?\)/g, '');
  if (g.ref.startsWith('wikidata/') || !mapped || !/\p{Script=Latin}/u.test(g.name) || /closed/i.test(g.name)) return title;
  if (mapped.toLowerCase() === title.toLowerCase()) return title;
  if (inDataset) return g.name.replace(/(^|[\s(])(\p{Ll})/gu, (_, before, letter) => before + letter.toUpperCase());
  return names(p).some((n) => similarity(n, g.name) >= 80 || similarity(n, mapped) >= 80) ? g.name : title;
}

fs.mkdirSync(OUT, { recursive: true });
const all = [];
const hi = [];
for (const code of curatedCities()) {
  const city = CITIES[code];
  const geocoded = JSON.parse(fs.readFileSync(geocodedFile(code), 'utf8'));
  const used = new Set();
  const places = loadPlaces(code);
  const imported = datasetRefs(code);
  // Explicit photo slots first, so that automatic matching never takes a photo another row asks for.
  for (const p of places) if (p.photo && photoByPlace.has(p.photo)) used.add(photoByPlace.get(p.photo).file);
  const rows = [];
  for (const p of places) {
    const g = geocoded[p.title];
    if (!g) throw new Error(`No coordinates for ${code} ${p.title}; run geocode.mjs ${code}`);
    const km = haversineKm(city.lat, city.lng, g.lat, g.lng);
    if (km > allowedKm(code, p.kind)) throw new Error(`${p.title} is ${km.toFixed(1)} km from ${city.name}`);
    let photo = p.photo ? photoByPlace.get(p.photo) : null;
    if (p.photo && !photo) console.warn(`  note: no photo in manifest for ${code} ${p.title} (${p.photo})`);
    if (!p.photo) {
      photo = placePhotos.find((m) => m.city === code && !used.has(m.file) && names(p).some((n) => similarity(n, m.subject) >= 92));
      if (photo) used.add(photo.file);
    }
    rows.push({
      city: code,
      title: p.title,
      description: p.en,
      category: p.category,
      venue: venueName(p, g, imported.has(g.ref)),
      address: addressOf(g.address ?? {}, p.locality, city),
      locality: p.locality,
      lat: g.lat.toFixed(5),
      lng: g.lng.toFixed(5),
      kind: p.kind,
      type: p.type,
      image_file: photo?.file ?? '',
      attribution: photo?.attributionText ?? '',
      source_note: (g.ref.startsWith('wikidata/') ? WIKIDATA_NOTE : SOURCE_NOTE)
        + (g.wikidata ? `; Wikidata ${g.wikidata}` : '') + (g.commons ? `; Commons ${g.commons}` : ''),
    });
    hi.push({ city: code, title: p.title, description_hi: p.hi });
  }
  const text = [csvLine(COLUMNS), ...rows.map((r) => csvLine(COLUMNS.map((c) => r[c])))].join('\n') + '\n';
  fs.writeFileSync(path.join(OUT, `${code}-suggestions.csv`), text);
  all.push(...rows);
  console.log(`${code}: ${rows.length} rows, ${rows.filter((r) => r.image_file).length} with a photo`);
}
fs.writeFileSync(path.join(OUT, 'all-suggestions.csv'), [csvLine(COLUMNS), ...all.map((r) => csvLine(COLUMNS.map((c) => r[c])))].join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'suggestions.hi.csv'), [csvLine(['city', 'title', 'description_hi']), ...hi.map((r) => csvLine([r.city, r.title, r.description_hi]))].join('\n') + '\n');
console.log(`total ${all.length} rows (all-suggestions.csv), ${hi.length} Hindi rows`);
