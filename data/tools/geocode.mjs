// Geocode the curated places with OpenStreetMap Nominatim (1 request/second, cached) and check each against its city radius.
// Usage: node geocode.mjs [cityCode ...]      Output: cache/geocode.json and a review table on stdout.
// A place's `q` may be a string or an array of fallback queries. Coordinates (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
import path from 'node:path';
import { CACHE_DIR, getJson } from './lib.mjs';
import { CITIES, loadPlaces, haversineKm, allowedKm } from './cities.mjs';

const wanted = process.argv.slice(2);
const outFile = path.join(CACHE_DIR, 'geocode.json');
const result = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};

// Prefer the place itself over a nearby shop, bus stop or house that happens to carry the same name.
const TYPE_RANK = (h) => {
  const c = `${h.category}/${h.type}`;
  if (/^(tourism|historic|leisure|natural|water|waterway|boundary|place)\//.test(c)) return 0;
  if (/^amenity\/(place_of_worship|courthouse|university|monastery|arts_centre|theatre)/.test(c)) return 0;
  if (/^(building|man_made|military|landuse)\//.test(c)) return 1;
  if (/^(shop|healthcare|office|craft)\/|^amenity\/(hospital|clinic|school|bank|restaurant|cafe)|^building\/(house|residential)|^highway\/bus_stop|^railway\/subway/.test(c)) return 3;
  return 2;
};

for (const [code, city] of Object.entries(CITIES)) {
  if (wanted.length && !wanted.includes(code)) continue;
  for (const p of loadPlaces(code)) {
    const maxKm = allowedKm(code, p.kind);
    const span = Math.max(0.5, maxKm / 80);
    const viewbox = [city.lng - span, city.lat + span, city.lng + span, city.lat - span].join(',');
    let best = null, tried = 0;
    for (const q of [...new Set([].concat(p.q).flatMap((x) => [x, x.split(',')[0]]).concat(p.title.replace(/\s*\(.*?\)/g, '')))]) {
      tried += 1;
      const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', limit: '6', countrycodes: 'in', 'accept-language': 'en', viewbox })}`;
      let hits = [];
      try {
        hits = await getJson(url, 'nominatim');
      } catch (e) {
        console.error(`! ${code} ${p.title}: ${e.message}`);
      }
      const ok = hits
        .map((h, i) => ({ h, i, km: haversineKm(city.lat, city.lng, Number(h.lat), Number(h.lon)) }))
        .filter((x) => x.km <= maxKm)
        .sort((a, b) => TYPE_RANK(a.h) - TYPE_RANK(b.h) || a.i - b.i);
      if (ok.length && TYPE_RANK(ok[0].h) < 3) {
        best = ok[0];
        break;
      }
      best ??= ok[0] ?? null;
    }
    result[`${code}|${p.title}`] = best
      ? { lat: Number(best.h.lat), lng: Number(best.h.lon), km: Math.round(best.km * 10) / 10, name: best.h.display_name, type: `${best.h.category}/${best.h.type}`, address: best.h.address ?? {} }
      : null;
    console.log(`${code} | ${p.title} | ${best ? `${best.km.toFixed(1)} km (max ${maxKm}) ${best.h.category}/${best.h.type} | ${best.h.display_name.slice(0, 80)}` : `NO RESULT in radius (tried ${tried})`}`);
  }
}
fs.writeFileSync(outFile, JSON.stringify(result, null, 1));
