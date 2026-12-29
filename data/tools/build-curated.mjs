// Build data/curated/*.csv from data/tools/places/<city>.json, the Nominatim cache (cache/geocode.json) and data/photos/manifest.json.
// Usage: node build-curated.mjs      (run geocode.mjs first; run build-photos.mjs first if photos changed)
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, CACHE_DIR } from './lib.mjs';
import { CITIES, loadPlaces, allowedKm, haversineKm } from './cities.mjs';

const OUT = path.join(DATA_DIR, 'curated');
const COLUMNS = ['city', 'title', 'description', 'category', 'venue', 'address', 'locality', 'lat', 'lng', 'kind', 'image_file', 'attribution', 'source_note'];
const SOURCE_NOTE = 'Coordinates © OpenStreetMap contributors (ODbL)';

const geocode = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'geocode.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'photos', 'manifest.json'), 'utf8'));
const photoByPlace = new Map();
for (const m of manifest) if (m.kind === 'place' && !photoByPlace.has(m.place)) photoByPlace.set(m.place, m);

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvLine = (cells) => cells.map(csvCell).join(',');

// Municipal zones, wards and revenue divisions are not how people describe a place.
const ADMIN_AREA = /\b(zone|ward|municipal corporation|metropolitan area)\b|taluka/i;

// Street-level address from the OpenStreetMap record; falls back to "<locality>, <city>" when OSM has no road.
function addressOf(a, locality, cityName, pinZone) {
  const road = /^(pathway|footway)$/i.test(a.road ?? '') ? '' : a.road;
  const area = [a.suburb, a.neighbourhood, a.city_district, a.quarter].find((v) => v && !ADMIN_AREA.test(v)) || locality;
  const town = [a.city, a.town, a.village, a.county].find((v) => v && !ADMIN_AREA.test(v)) || cityName;
  // OSM sometimes carries a PIN code from another state; the first digit of an Indian PIN is its postal zone.
  const postcode = a.postcode?.startsWith(pinZone) ? a.postcode : '';
  const parts = [road, area, town, postcode].filter(Boolean);
  const uniq = parts.filter((p, i) => parts.indexOf(p) === i);
  return uniq.length >= 2 ? uniq.join(', ') : `${locality}, ${cityName}`;
}

fs.mkdirSync(OUT, { recursive: true });
const all = [];
const hi = [];
for (const [code, city] of Object.entries(CITIES)) {
  const rows = [];
  for (const p of loadPlaces(code)) {
    const g = geocode[`${code}|${p.title}`];
    if (!g) throw new Error(`No coordinates for ${code} ${p.title}; run geocode.mjs`);
    const km = haversineKm(city.lat, city.lng, g.lat, g.lng);
    if (km > allowedKm(code, p.kind)) throw new Error(`${p.title} is ${km.toFixed(1)} km from ${city.name}`);
    const photo = p.photo ? photoByPlace.get(p.photo) : null;
    if (p.photo && !photo) console.warn(`  note: no photo in manifest for ${code} ${p.title} (${p.photo})`);
    rows.push({
      city: code,
      title: p.title,
      description: p.en,
      category: p.category,
      venue: p.title.replace(/\s*\(.*?\)/g, ''),
      address: addressOf(g.address, p.locality, city.name, city.pinZone),
      locality: p.locality,
      lat: g.lat.toFixed(5),
      lng: g.lng.toFixed(5),
      kind: p.kind,
      image_file: photo?.file ?? '',
      attribution: photo?.attributionText ?? '',
      source_note: SOURCE_NOTE,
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
