#!/usr/bin/env node
// Downloads hangout places for a city from OpenStreetMap (Overpass API) into data/places/<city>.jsonl.gz.
// Cities (centre and radius) come from data/places/cities.json: onboarding a city is one entry there, no code.
// Polite by design: sequential queries, [timeout:180], retry with backoff, a descriptive User-Agent and a raw response cache
// under .irl-local/overpass-cache (never committed). Only a whitelist of tags is written, so phone numbers and email addresses
// never leave this script. The Java importer (app.irlaround.api.places.osm) cleans, scores, caps and upserts the result.
//
//   node scripts/import-places-fetch.mjs --city=blr          one city of cities.json
//   node scripts/import-places-fetch.mjs --city=all          every city of cities.json, one after another
//   node scripts/import-places-fetch.mjs --city=goi --lat=15.4909 --lng=73.8278 --radius-km=30     a city not listed yet
//   options: --out=data/places  --cache=.irl-local/overpass-cache  --refresh  --endpoint=<url>  --pause=3  --allow-partial
//
// Data: (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright). See docs/irl/PLACES.md.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER_AGENT = 'IRLAround-places/1.0 (RichardHenryJames repo)';
const ATTRIBUTION = '© OpenStreetMap contributors';

export const CITIES = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'places', 'cities.json'), 'utf8')).cities.map((c) => [c.slug, c]));

// One query per group, so a failure or a timeout only repeats a small part of the work. Every selector requires a name.
export const GROUPS = {
  restaurants: ['nwr["amenity"="restaurant"]["name"]'],
  cafes: ['nwr["amenity"="cafe"]["name"]'],
  quick_bites: ['nwr["amenity"~"^(fast_food|food_court|ice_cream)$"]["name"]', 'nwr["shop"~"^(ice_cream|bakery|pastry|confectionery)$"]["name"]'],
  nightlife: ['nwr["amenity"~"^(bar|pub|biergarten|nightclub)$"]["name"]', 'nwr["craft"="brewery"]["name"]'],
  parks: ['nwr["leisure"~"^(park|garden|nature_reserve)$"]["name"]'],
  outdoors: ['nwr["natural"~"^(beach|water|waterfall)$"]["name"]', 'nwr["waterway"="waterfall"]["name"]', 'nwr["tourism"="viewpoint"]["name"]',
    'nwr["boundary"~"^(national_park|protected_area)$"]["name"]'],
  culture: ['nwr["tourism"~"^(museum|gallery)$"]["name"]', 'nwr["amenity"~"^(theatre|cinema|arts_centre|music_venue)$"]["name"]'],
  heritage: ['nwr["historic"~"^(fort|monument|castle|archaeological_site|memorial|temple|tomb|ruins|city_gate|stepwell|palace|church|mosque|monastery)$"]["name"]',
    'nwr["historic"]["name"]["wikidata"]'],
  // Places of worship only when they are known beyond the neighbourhood (the importer files them as heritage sites).
  worship: ['nwr["amenity"="place_of_worship"]["name"]["wikidata"]', 'nwr["amenity"="place_of_worship"]["name"]["wikipedia"]',
    'nwr["amenity"="place_of_worship"]["name"]["historic"]', 'nwr["amenity"="place_of_worship"]["name"]["tourism"="attraction"]'],
  shopping: ['nwr["amenity"="marketplace"]["name"]', 'nwr["shop"="mall"]["name"]'],
  activities: ['nwr["leisure"~"^(bowling_alley|amusement_arcade|sports_centre|stadium|water_park|miniature_golf|trampoline_park|escape_game|hackerspace)$"]["name"]',
    'nwr["sport"~"karting|paintball"]["name"]'],
  attractions: ['nwr["tourism"~"^(attraction|zoo|theme_park|aquarium)$"]["name"]'],
  books_cowork: ['nwr["shop"="books"]["name"]', 'nwr["amenity"="coworking_space"]["name"]'],
};

// Neighbourhood names, so that places without an address can still say where they are.
export const AREAS = ['node["place"~"^(suburb|quarter|neighbourhood|locality|town|village|hamlet)$"]["name"]'];

// Everything else (phone, mobile, fax, email, contact:*, operator, payment ...) is dropped on purpose.
const KEEP_TAGS = new Set([
  'name', 'name:en', 'name:hi', 'official_name', 'amenity', 'shop', 'tourism', 'leisure', 'natural', 'historic', 'craft', 'water',
  'cuisine', 'opening_hours', 'website', 'contact:website', 'brand', 'brand:wikidata', 'wikidata', 'wikipedia', 'stars', 'rating',
  'outdoor_seating', 'wheelchair', 'internet_access', 'reservation', 'microbrewery', 'garden:type', 'description', 'description:en',
  'addr:housenumber', 'addr:housename', 'addr:street', 'addr:suburb', 'addr:neighbourhood', 'addr:locality', 'addr:city',
  'addr:postcode', 'addr:district', 'addr:place', 'disused', 'abandoned', 'demolished', 'razed', 'access',
  'heritage', 'memorial', 'waterway', 'boundary', 'sport', 'religion', 'theatre:genre',
]);

const options = parseArgs(process.argv.slice(2));
const stats = { httpCalls: 0, cacheHits: 0, retries: 0, splits: 0 };

function parseArgs(args) {
  const out = { out: path.join(ROOT, 'data', 'places'), cache: path.join(ROOT, '.irl-local', 'overpass-cache'), refresh: false,
    endpoint: 'https://overpass-api.de/api/interpreter', pause: 3, allowPartial: false };
  for (const arg of args) {
    const [key, ...rest] = arg.replace(/^--/, '').split('=');
    const value = rest.join('=');
    if (key === 'refresh') out.refresh = true;
    else if (key === 'allow-partial') out.allowPartial = true;
    else if (key === 'pause') out.pause = Number(value);
    else if (key === 'radius-km') out.radiusKm = Number(value);
    else if (['lat', 'lng'].includes(key)) out[key] = Number(value);
    else if (['city', 'out', 'cache', 'endpoint'].includes(key)) out[key] = value;
    else throw new Error(`Unknown option --${key}`);
  }
  if (!path.isAbsolute(out.out)) out.out = path.resolve(process.cwd(), out.out);
  if (!path.isAbsolute(out.cache)) out.cache = path.resolve(process.cwd(), out.cache);
  return out;
}

const sleep = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));
const log = (message) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`);

export function buildQuery(selectors, area) {
  const filter = area.bbox
    ? `(${area.bbox.south},${area.bbox.west},${area.bbox.north},${area.bbox.east})`
    : `(around:${area.radiusKm * 1000},${area.lat},${area.lng})`;
  return `[out:json][timeout:180];\n(\n${selectors.map((s) => `  ${s}${filter};`).join('\n')}\n);\nout tags bb;`;
}

function bboxOf(area) {
  const dLat = area.radiusKm / 110.574;
  const dLng = area.radiusKm / (111.32 * Math.cos((area.lat * Math.PI) / 180));
  return { south: area.lat - dLat, north: area.lat + dLat, west: area.lng - dLng, east: area.lng + dLng };
}

const round = (n) => Math.round(n * 1e5) / 1e5;

function tiles(bbox) {
  const midLat = (bbox.south + bbox.north) / 2;
  const midLng = (bbox.west + bbox.east) / 2;
  return [
    { south: bbox.south, north: midLat, west: bbox.west, east: midLng }, { south: bbox.south, north: midLat, west: midLng, east: bbox.east },
    { south: midLat, north: bbox.north, west: bbox.west, east: midLng }, { south: midLat, north: bbox.north, west: midLng, east: bbox.east },
  ].map((b) => ({ bbox: { south: round(b.south), north: round(b.north), west: round(b.west), east: round(b.east) } }));
}

async function overpass(query, label, cacheKey) {
  const file = path.join(options.cache, `${cacheKey}.${crypto.createHash('sha1').update(options.endpoint + query).digest('hex').slice(0, 12)}.json`);
  if (!options.refresh && fs.existsSync(file)) {
    stats.cacheHits++;
    log(`${label}: cache hit`);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  let delay = 15;
  for (let attempt = 1; attempt <= 6; attempt++) {
    stats.httpCalls++;
    try {
      const response = await fetch(options.endpoint, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(240_000),
      });
      if (response.ok) {
        const text = await response.text();
        const json = JSON.parse(text);
        if (json.remark && /runtime error|out of memory|timed out/i.test(json.remark)) throw new Error(`Overpass remark: ${json.remark}`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
        log(`${label}: ${json.elements.length} elements (attempt ${attempt})`);
        return json;
      }
      const retryAfter = Number(response.headers.get('retry-after'));
      log(`${label}: HTTP ${response.status}${retryAfter ? ` (retry-after ${retryAfter}s)` : ''}`);
      if (![429, 500, 502, 503, 504].includes(response.status)) throw new Error(`HTTP ${response.status}`);
      if (retryAfter) delay = Math.max(delay, retryAfter);
    } catch (error) {
      log(`${label}: ${error.message}`);
      if (attempt === 6) throw error;
    }
    stats.retries++;
    const wait = delay + Math.random() * 5;
    log(`${label}: waiting ${wait.toFixed(0)}s before retry ${attempt + 1}`);
    await sleep(wait);
    delay = Math.min(delay * 2, 240);
  }
  throw new Error(`${label}: no answer from Overpass`);
}

async function runGroup(city, group, selectors, area) {
  const label = `${city} ${group}`;
  try {
    return (await overpass(buildQuery(selectors, area), label, `${city}/${group}`)).elements;
  } catch (error) {
    log(`${label}: failing as one query (${error.message}); splitting the area into four tiles`);
    stats.splits++;
    const elements = [];
    let index = 0;
    for (const tile of tiles(bboxOf(area))) {
      await sleep(options.pause);
      index++;
      elements.push(...(await overpass(buildQuery(selectors, tile), `${label} tile ${index}/4`, `${city}/${group}-tile${index}`)).elements);
    }
    return elements;
  }
}

/** A node keeps its point; a way or relation keeps its bounding box and the box centre (Overpass' own definition of "center"). */
export function slim(element) {
  const tags = {};
  for (const [key, value] of Object.entries(element.tags || {})) if (KEEP_TAGS.has(key)) tags[key] = String(value).slice(0, 300);
  const out = { type: element.type, id: element.id };
  if (element.type === 'node') { out.lat = element.lat; out.lon = element.lon; }
  else {
    const b = element.bounds;
    out.center = element.center ?? { lat: round7((b.minlat + b.maxlat) / 2), lon: round7((b.minlon + b.maxlon) / 2) };
    if (b) out.box = [b.minlat, b.minlon, b.maxlat, b.maxlon];
  }
  out.n = Object.keys(element.tags || {}).length;
  out.tags = tags;
  return out;
}

const round7 = (n) => Math.round(n * 1e7) / 1e7;
const hasPosition = (e) => (e.type === 'node' ? e.lat != null : !!(e.center || e.bounds));

// Only Latin names: the locality is shown in every language.
function areaLine(element) {
  const name = element.tags?.['name:en'] ?? element.tags?.name;
  if (!name || element.lat == null || !/^[\p{Script=Latin}\p{N}\p{P}\s]+$/u.test(name)) return null;
  return { area: { name: name.slice(0, 80), kind: element.tags.place, lat: element.lat, lon: element.lon } };
}

async function fetchCity(slug, area) {
  const before = { ...stats };
  const byRef = new Map();
  let areas = [];
  let groupsDone = 0;
  const failures = [];
  for (const [group, selectors] of Object.entries({ ...GROUPS, areas: AREAS })) {
    try {
      const found = await runGroup(slug, group, selectors, area);
      if (group === 'areas') {
        areas = found.map(areaLine).filter(Boolean).sort((a, b) => a.area.name.localeCompare(b.area.name) || a.area.lat - b.area.lat);
      } else {
        for (const element of found) if (hasPosition(element)) byRef.set(`${element.type}/${element.id}`, slim(element));
      }
      groupsDone++;
    } catch (error) {
      failures.push(`${group}: ${error.message}`);
      log(`${slug} ${group}: GAVE UP (${error.message})`);
    }
    await sleep(options.pause);
  }
  if (failures.length && !options.allowPartial) throw new Error(`${slug}: ${failures.length} group(s) failed, nothing written (${failures.join('; ')})`);
  const order = (e) => e.type + String(e.id).padStart(14, '0');
  const elements = [...byRef.values()].sort((a, b) => order(a).localeCompare(order(b)));
  const meta = {
    city: slug, center: { lat: area.lat, lng: area.lng }, radiusKm: area.radiusKm, source: 'OpenStreetMap via the Overpass API',
    attribution: ATTRIBUTION, license: 'ODbL 1.0', endpoint: options.endpoint, fetchedAt: new Date().toISOString(),
    groups: Object.keys(GROUPS).length + 1, groupsDone, elements: elements.length, areas: areas.length,
    httpCalls: stats.httpCalls - before.httpCalls, cacheHits: stats.cacheHits - before.cacheHits, retries: stats.retries - before.retries,
    tileSplits: stats.splits - before.splits,
  };
  fs.mkdirSync(options.out, { recursive: true });
  const lines = [JSON.stringify({ meta }), ...elements.map((e) => JSON.stringify(e)), ...areas.map((a) => JSON.stringify(a))].join('\n') + '\n';
  const target = path.join(options.out, `${slug}.jsonl.gz`);
  fs.writeFileSync(target, zlib.gzipSync(lines, { level: 9 }));
  log(`${slug}: wrote ${elements.length} elements and ${areas.length} areas to ${path.relative(ROOT, target)} (${(fs.statSync(target).size / 1024).toFixed(0)} KiB), ${meta.httpCalls} HTTP calls, ${meta.cacheHits} cache hits`);
  return meta;
}

async function main() {
  if (!options.city) throw new Error('Pass --city=<slug|all>');
  const cities = options.city === 'all' ? Object.keys(CITIES) : [options.city];
  const summary = [];
  for (const slug of cities) {
    const known = CITIES[slug];
    const area = { lat: options.lat ?? known?.lat, lng: options.lng ?? known?.lng, radiusKm: options.radiusKm ?? known?.radiusKm };
    if ([area.lat, area.lng, area.radiusKm].some((v) => typeof v !== 'number' || Number.isNaN(v))) {
      throw new Error(`Unknown city "${slug}": add it to data/places/cities.json or pass --lat, --lng and --radius-km`);
    }
    try {
      summary.push(await fetchCity(slug, area));
    } catch (error) {
      log(`${slug}: FAILED: ${error.message}`);
      summary.push({ city: slug, failed: error.message });
      process.exitCode = 1;
    }
  }
  console.log(JSON.stringify({ summary, totals: { ...stats } }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
