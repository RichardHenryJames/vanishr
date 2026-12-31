// Try Nominatim queries and print the top hits with distance from a city centre. Usage: node probe-nominatim.mjs <city> "query 1" "query 2" ...
import { getJson } from './lib.mjs';
import { CITIES, haversineKm } from './cities.mjs';

const [code, ...queries] = process.argv.slice(2);
const city = CITIES[code];
for (const q of queries) {
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: 'jsonv2', limit: '5', countrycodes: 'in', 'accept-language': 'en' })}`;
  const hits = await getJson(url, 'nominatim');
  console.log(`\n"${q}" -> ${hits.length}`);
  for (const h of hits) console.log(`  ${haversineKm(city.lat, city.lng, Number(h.lat), Number(h.lon)).toFixed(1)} km ${h.osm_type}/${h.osm_id} ${h.category}/${h.type} | ${h.display_name.slice(0, 100)}`);
}
