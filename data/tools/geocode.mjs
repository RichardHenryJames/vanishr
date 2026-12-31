// Resolve every curated place to an OpenStreetMap object and record it in geocoded/<city>.json (coordinates, mapped name,
// address parts). Order: the "osm" or "wikidata" reference pinned in the list; the city's OpenStreetMap dataset
// (data/places/<city>.jsonl.gz); Nominatim search (1 request/second, cached). Points must lie within the city radius (day
// trips up to 3 x, at most 120 km). Places with a Wikidata item are checked for a closure or demolition date.
// Coordinates (c) OpenStreetMap contributors, ODbL (Wikidata coordinates are CC0).
// Usage: node geocode.mjs [city ...] [--refresh]        (only places not resolved yet are looked up unless --refresh)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DATA_DIR, getJson } from './lib.mjs';
import { CITIES, curatedCities, loadPlaces, geocodedFile, haversineKm, allowedKm } from './cities.mjs';
import { similarity, words } from './names.mjs';

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const wanted = args.filter((a) => !a.startsWith('--'));
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const FAR_FROM_CENTRE_KM = 0.5;

function tagFamily(t) {
  if (/^(university|college)$/.test(t.amenity ?? '')) return 'campus';
  if (/^(music_venue|community_centre|events_venue|studio)$/.test(t.amenity ?? '')) return 'arts';
  if (/^(restaurant|cafe|fast_food|food_court|ice_cream)$/.test(t.amenity ?? '') || /^(bakery|confectionery|pastry|ice_cream)$/.test(t.shop ?? '')) return 'food';
  if (/^(bar|pub|nightclub|biergarten)$/.test(t.amenity ?? '') || t.craft === 'brewery') return 'drinks';
  if (t.amenity === 'cinema') return 'cinema';
  if (t.amenity === 'theatre' || t.amenity === 'arts_centre' || t.tourism === 'gallery') return 'arts';
  if (t.tourism === 'museum') return 'museum';
  if (t.leisure === 'park' || t.leisure === 'garden') return 'green';
  if (t.leisure === 'nature_reserve' || t.boundary || t.waterway === 'waterfall' || t.natural === 'waterfall' || t.tourism === 'viewpoint') return 'nature';
  if (t.natural === 'water') return 'water';
  if (t.natural === 'beach') return 'beach';
  if (t.shop === 'mall' || t.amenity === 'marketplace') return 'market';
  if (t.shop === 'books') return 'books';
  if (t.amenity === 'coworking_space') return 'cowork';
  if (/^(sports_centre|stadium)$/.test(t.leisure ?? '')) return 'sport';
  if (t.leisure === 'water_park' || /^(zoo|theme_park|aquarium)$/.test(t.tourism ?? '')) return 'amusement';
  if (t.leisure) return 'leisure';
  if (t.historic || t.amenity === 'place_of_worship') return 'heritage';
  if (t.tourism === 'attraction') return 'sight';
  return 'unknown';
}

/** Which kinds of OpenStreetMap object can be a place of each venue type. */
const COMPATIBLE = {
  restaurant: ['food', 'drinks'], cafe: ['food'], fast_food: ['food'], street_food: ['food', 'market', 'sight'], dessert: ['food'], food_court: ['food'],
  bar: ['drinks', 'food'], pub: ['drinks', 'food'], brewery: ['drinks', 'food'], nightclub: ['drinks'],
  park: ['green', 'nature', 'sight', 'water'], garden: ['green', 'sight', 'heritage'], lake: ['water', 'nature', 'green', 'sight'], beach: ['beach', 'sight'],
  viewpoint: ['nature', 'sight', 'heritage', 'green', 'water'], trail: ['nature', 'green', 'water', 'sight'],
  museum: ['museum', 'heritage', 'sight', 'arts'], art_gallery: ['arts', 'museum', 'sight'], theatre: ['arts', 'sight', 'museum'], cinema: ['cinema', 'arts'],
  heritage: ['heritage', 'sight', 'museum', 'green', 'water', 'arts'], market: ['market', 'sight'], mall: ['market'],
  bowling: ['leisure', 'sport', 'amusement'], arcade: ['leisure', 'amusement'], sports_venue: ['sport', 'leisure'],
  amusement: ['amusement', 'leisure', 'green', 'sight', 'museum'], bookstore: ['books'], coworking: ['cowork', 'campus'],
  activity_centre: ['arts', 'leisure', 'museum', 'sight', 'food'], comedy_club: ['arts', 'drinks', 'food', 'sight'],
  live_music: ['arts', 'drinks', 'food', 'sight'], campus: ['campus'], other: ['sight', 'heritage', 'market', 'green', 'nature', 'arts', 'water'],
};
const FOODISH = ['restaurant', 'cafe', 'fast_food', 'street_food', 'dessert', 'bar', 'pub', 'brewery', 'nightclub', 'bookstore', 'coworking',
  'comedy_club', 'live_music', 'activity_centre'];

function loadDataset(code) {
  const file = path.join(DATA_DIR, 'places', `${code}.jsonl.gz`);
  const elements = [], areas = [];
  if (!fs.existsSync(file)) return { elements, areas };
  for (const line of zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').split('\n')) {
    if (!line.trim()) continue;
    const e = JSON.parse(line);
    if (e.area) areas.push(e.area);
    else if (e.type) elements.push({ ref: `${e.type}/${e.id}`, lat: e.lat ?? e.center.lat, lng: e.lon ?? e.center.lon, tags: e.tags, family: tagFamily(e.tags) });
  }
  return { elements, areas };
}

const displayName = (tags) => tags['name:en'] ?? tags.name;
const noParens = (s) => s.replace(/\s*\(.*?\)/g, '');
const inParens = (s) => s.match(/\((.*?)\)/)?.slice(1) ?? [];
const queryNames = (p) => [...new Set([noParens(p.title), ...inParens(p.title), ...[].concat(p.q ?? []).map((q) => q.split(',')[0]), p.venue].filter(Boolean))];

function matchDataset(code, p, dataset) {
  const city = CITIES[code];
  const names = queryNames(p);
  // A locality that is a known neighbourhood tells branches of the same name apart.
  const area = p.locality && dataset.areas.find((a) => words(a.name).join('') === words(p.locality).join(''));
  const near = p.near ? { lat: p.near[0], lng: p.near[1] } : area ? { lat: area.lat, lng: area.lon } : null;
  let best = null;
  for (const e of dataset.elements) {
    const own = [e.tags['name:en'], e.tags.name, e.tags.official_name, e.tags['name:hi']].filter(Boolean).flatMap((o) => [o, noParens(o), ...inParens(o)]);
    let score = 0;
    for (const n of names) for (const o of own) score = Math.max(score, similarity(n, o));
    if (!score || haversineKm(city.lat, city.lng, e.lat, e.lng) > allowedKm(code, p.kind)) continue;
    score += (COMPATIBLE[p.type] ?? []).includes(e.family) ? 10 : -40;
    if (e.tags.wikidata) score += 5;
    if (!e.ref.startsWith('node')) score += 2;
    if (near) score -= Math.min(30, haversineKm(near.lat, near.lng, e.lat, e.lng) * 3);
    if (!best || score > best.score) best = { e, score };
  }
  return best && best.score >= 80 ? best.e : null;
}

const TYPE_RANK = (h) => {
  const c = `${h.category}/${h.type}`;
  if (/^(tourism|historic|leisure|natural|water|waterway|boundary|place)\//.test(c)) return 0;
  if (/^amenity\/(place_of_worship|courthouse|university|monastery|arts_centre|theatre|marketplace|cinema)/.test(c)) return 0;
  if (/^(building|man_made|military|landuse)\//.test(c)) return 1;
  if (/^(shop|healthcare|office|craft)\/|^amenity\/(hospital|clinic|school|bank)|^building\/(house|residential)|^highway\/bus_stop|^railway\//.test(c)) return 3;
  return 2;
};

async function searchNominatim(code, p) {
  const city = CITIES[code];
  const maxKm = allowedKm(code, p.kind);
  const span = Math.max(0.5, maxKm / 80);
  const viewbox = [city.lng - span, city.lat + span, city.lng + span, city.lat - span].join(',');
  const names = queryNames(p);
  const queries = [...new Set([...[].concat(p.q ?? []), ...names.map((n) => `${n}, ${city.name}`), ...names])];
  const foodish = FOODISH.includes(p.type);
  let fallback = null;
  for (const q of queries) {
    const url = `${NOMINATIM}/search?${new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', namedetails: '1', limit: '8', countrycodes: city.countryCode, 'accept-language': 'en', viewbox })}`;
    const hits = await getJson(url, 'nominatim');
    const ok = hits
      .map((h, i) => {
        const name = h.namedetails?.['name:en'] ?? h.namedetails?.name ?? h.name ?? '';
        const sim = Math.max(0, ...names.flatMap((n) => [similarity(n, name), similarity(n, h.namedetails?.name ?? '')]));
        return { h, i, name, sim, km: haversineKm(city.lat, city.lng, Number(h.lat), Number(h.lon)) };
      })
      .filter((x) => x.km <= maxKm)
      .sort((a, b) => b.sim - a.sim || (foodish ? 0 : TYPE_RANK(a.h) - TYPE_RANK(b.h)) || a.i - b.i);
    if (ok.length && ok[0].sim >= 80 && (foodish || TYPE_RANK(ok[0].h) < 3)) return { ...ok[0], via: 'nominatim' };
    fallback ??= ok.find((x) => TYPE_RANK(x.h) < 3) ?? null;
  }
  return fallback ? { ...fallback, via: 'nominatim?' } : null;
}

const osmId = (ref) => ref[0].toUpperCase() + ref.split('/')[1];

/** Address parts, current names and Wikidata ids, 50 OpenStreetMap objects per request. */
async function lookup(refs) {
  const out = new Map();
  for (let i = 0; i < refs.length; i += 50) {
    const url = `${NOMINATIM}/lookup?${new URLSearchParams({ osm_ids: refs.slice(i, i + 50).map(osmId).join(','), format: 'jsonv2', addressdetails: '1', namedetails: '1', extratags: '1', 'accept-language': 'en' })}`;
    for (const h of await getJson(url, 'nominatim')) out.set(`${h.osm_type}/${h.osm_id}`, h);
  }
  return out;
}

const ADDRESS_KEYS = ['road', 'neighbourhood', 'quarter', 'suburb', 'city_district', 'city', 'town', 'village', 'county', 'postcode'];
const address = (h) => Object.fromEntries(ADDRESS_KEYS.filter((k) => h?.address?.[k]).map((k) => [k, h.address[k]]));
const round = (n) => Math.round(n * 1e5) / 1e5;
const qid = (tag) => tag?.split(';')[0].trim().match(/^Q\d+$/)?.[0];
const wikidataId = (element) => qid(element?.tags.wikidata);

async function entities(qids) {
  const url = `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: 'wbgetentities', ids: qids.join('|'), props: 'claims|labels', languages: 'en', format: 'json' })}`;
  return (await getJson(url, 'wikidata')).entities ?? {};
}

async function fromWikidata(qid) {
  const e = (await entities([qid]))[qid];
  const at = e?.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
  return at ? { ref: `wikidata/${qid}`, name: e.labels?.en?.value, lat: at.latitude, lng: at.longitude, via: 'wikidata', address: {} } : null;
}

/**
 * Closure and picture of each item: a date of demolition (P576) or official closure (P3999) means not a place to go any more;
 * the image (P18) is a Commons file the photo tools can start from.
 */
async function wikidataFacts(qids) {
  const facts = new Map();
  for (let i = 0; i < qids.length; i += 50) {
    for (const [id, entity] of Object.entries(await entities(qids.slice(i, i + 50)))) {
      facts.set(id, {
        closed: Boolean(entity.claims?.P576 || entity.claims?.P3999),
        image: entity.claims?.P18?.[0]?.mainsnak?.datavalue?.value,
      });
    }
  }
  return facts;
}

const problems = [];
for (const code of curatedCities()) {
  if (wanted.length && !wanted.includes(code)) continue;
  const places = loadPlaces(code);
  const file = geocodedFile(code);
  const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const dataset = loadDataset(code);
  const byRef = new Map(dataset.elements.map((e) => [e.ref, e]));
  const result = {};
  const needAddress = [];
  for (const p of places) {
    const kept = previous[p.title];
    const pinned = p.osm ?? (p.wikidata && `wikidata/${p.wikidata}`);
    if (kept && !refresh && (!pinned || pinned === kept.ref)) {
      result[p.title] = pinned ? { ...kept, via: 'pinned' } : kept;
      continue;
    }
    let record = null;
    if (p.wikidata && !p.osm) {
      // For places OpenStreetMap does not map yet: the item's own coordinates (Wikidata is CC0).
      record = await fromWikidata(p.wikidata);
    } else if (p.osm) {
      const e = byRef.get(p.osm);
      record = e ? { ref: e.ref, name: displayName(e.tags), lat: e.lat, lng: e.lng, via: 'pinned' } : { ref: p.osm, via: 'pinned' };
      needAddress.push(record);
    } else {
      const e = matchDataset(code, p, dataset);
      if (e) {
        record = { ref: e.ref, name: displayName(e.tags), lat: e.lat, lng: e.lng, via: 'dataset' };
        needAddress.push(record);
      } else {
        const hit = await searchNominatim(code, p);
        if (hit) record = { ref: `${hit.h.osm_type}/${hit.h.osm_id}`, name: hit.name, lat: Number(hit.h.lat), lng: Number(hit.h.lon), via: hit.via, address: address(hit.h) };
      }
    }
    if (record) result[p.title] = record;
    else problems.push(`${code} | ${p.title} | not found`);
  }
  // Records outside the dataset learn their Wikidata item from the lookup (null: looked up, none).
  const untagged = Object.values(result).filter((r) => r.wikidata === undefined && !r.ref.startsWith('wikidata/') && !byRef.has(r.ref) && !needAddress.includes(r));
  const found = await lookup([...needAddress, ...untagged].map((r) => r.ref));
  for (const r of untagged) r.wikidata = qid(found.get(r.ref)?.extratags?.wikidata) ?? null;
  for (const r of needAddress) {
    const h = found.get(r.ref);
    r.address = address(h);
    if (!h) continue;
    if (!byRef.has(r.ref)) r.wikidata = qid(h.extratags?.wikidata) ?? null;
    r.name ??= h.namedetails?.['name:en'] ?? h.namedetails?.name ?? h.name;
    // The centre of a large outline's bounding box can fall far from the place (even outside it); Nominatim's point lies within.
    if (r.lat === undefined || (!r.ref.startsWith('node/') && haversineKm(r.lat, r.lng, Number(h.lat), Number(h.lon)) > FAR_FROM_CENTRE_KM)) {
      Object.assign(r, { lat: Number(h.lat), lng: Number(h.lon) });
    }
  }
  const qidOf = (r) => wikidataId(byRef.get(r.ref)) ?? r.ref.match(/^wikidata\/(Q\d+)/)?.[1] ?? r.wikidata ?? undefined;
  const facts = await wikidataFacts([...new Set(Object.values(result).map(qidOf).filter(Boolean))]);
  for (const p of places) {
    const r = result[p.title];
    if (!r) continue;
    if (r.lat === undefined) {
      problems.push(`${code} | ${p.title} | pinned ${r.ref} does not exist`);
      delete result[p.title];
      continue;
    }
    r.lat = round(r.lat);
    r.lng = round(r.lng);
    const item = qidOf(r);
    if (item) r.wikidata = item;
    const image = facts.get(item)?.image;
    if (image) r.commons = `File:${image}`;
    else delete r.commons;
    if (facts.get(item)?.closed) problems.push(`${code} | ${p.title} | Wikidata ${item} has a closure or demolition date`);
    const km = haversineKm(CITIES[code].lat, CITIES[code].lng, r.lat, r.lng);
    if (km > allowedKm(code, p.kind)) problems.push(`${code} | ${p.title} | ${km.toFixed(1)} km from the centre`);
    if (r.via === 'nominatim?') problems.push(`${code} | ${p.title} | weak match: ${r.ref} "${r.name}" (${km.toFixed(1)} km)`);
    const before = previous[p.title];
    if (before && haversineKm(before.lat, before.lng, r.lat, r.lng) > 0.3) problems.push(`${code} | ${p.title} | moved to ${r.ref} "${r.name}"`);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(Object.fromEntries(places.filter((p) => result[p.title]).map((p) => [p.title, result[p.title]])), null, 1) + '\n');
  const via = Object.values(result).reduce((m, r) => ({ ...m, [r.via]: (m[r.via] ?? 0) + 1 }), {});
  console.log(`${code}: ${Object.keys(result).length}/${places.length} resolved ${JSON.stringify(via)}`);
}
if (problems.length) console.log(`\nTo review:\n  ${problems.join('\n  ')}`);
