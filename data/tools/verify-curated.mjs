// Validate data/curated: headers, UTF-8, quoting, category and type ids, coordinates, forbidden content (dates, prices, hours, URLs),
// uniqueness (also of venues, which the loader merges), lengths, image files, Hindi parity. Usage: node verify-curated.mjs
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './lib.mjs';
import { CITIES, CATEGORIES, KINDS, TYPES, curatedCities, haversineKm, allowedKm } from './cities.mjs';
import { similarity } from './names.mjs';

const CURATED = path.join(DATA_DIR, 'curated');
const PHOTOS = path.join(DATA_DIR, 'photos');
const COLUMNS = ['city', 'title', 'description', 'category', 'venue', 'address', 'locality', 'lat', 'lng', 'kind', 'type', 'image_file', 'attribution', 'source_note'];
const HI_COLUMNS = ['city', 'title', 'description_hi'];
const SOURCE_NOTE = /^(Coordinates © OpenStreetMap contributors \(ODbL\)|Coordinates from Wikidata \(CC0\))(; Wikidata Q\d+)?(; Commons File:[^;]+)?$/;
const errors = [];
const fail = (m) => errors.push(m);

function readUtf8(file) {
  const buf = fs.readFileSync(file);
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) fail(`${path.basename(file)}: has a UTF-8 BOM (the importer expects none)`);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    fail(`${path.basename(file)}: not valid UTF-8`);
    return '';
  }
}

// RFC 4180 parser: quoted cells may contain commas, quotes ("") and newlines.
function parseCsv(text, name) {
  const rows = [];
  let row = [], cell = '', quoted = false, i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 2; continue; }
      if (ch === '"') { quoted = false; i += 1; if (i < text.length && !',\n\r'.includes(text[i])) fail(`${name}: text after closing quote near "${cell.slice(0, 30)}"`); continue; }
      cell += ch; i += 1; continue;
    }
    if (ch === '"' && cell === '') { quoted = true; i += 1; continue; }
    if (ch === '"') fail(`${name}: stray quote in unquoted cell near "${cell.slice(0, 30)}"`);
    if (ch === ',') { row.push(cell); cell = ''; i += 1; continue; }
    if (ch === '\r') { i += 1; continue; }
    if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i += 1; continue; }
    cell += ch; i += 1;
  }
  if (quoted) fail(`${name}: unterminated quote`);
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function load(file, columns) {
  const name = path.basename(file);
  const rows = parseCsv(readUtf8(file), name);
  if (!rows.length || rows[0].join(',') !== columns.join(',')) fail(`${name}: header must be ${columns.join(',')}`);
  return rows.slice(1).map((cells, n) => {
    if (cells.length !== columns.length) fail(`${name} line ${n + 2}: ${cells.length} cells, expected ${columns.length}`);
    return Object.fromEntries(columns.map((c, k) => [c, cells[k] ?? '']));
  });
}

// Forbidden in descriptions: dates, prices, opening hours, URLs, promotion.
const MONTHS = '(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)';
const RULES = [
  ['date', new RegExp(`\\b\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b${MONTHS}\\.? \\d{1,2}\\b|\\b\\d{1,2}(st|nd|rd|th)? ${MONTHS}\\b|\\b(19|20)\\d{2}\\b`, 'i')],
  ['price', /[₹$€£]|\b(rs|inr|usd|rupees?)\b|\b(free entry|free admission|entry fee|admission|tickets?|fees?|price[sd]?|costs?|cheap|discount\w*|offers?)\b/i],
  ['opening hours', /\b\d{1,2}(:\d{2})?\s?(am|pm)\b|\b(opens?|closes?|closed)\s+(at|from|till|until|daily|every|on|all|24)\b|\b24\s?(hours|hrs|\/7|x7)\b|\b(opening|closing|visiting)\s+(hours|times?)\b/i],
  ['url or contact', /https?:|www\.|\.(com|in|org|net)\b|@|\b\d{10}\b/i],
  ['promotion', /\b(book now|buy now|best price|must[- ]visit|sale|sponsored|advert\w*|promo\w*)\b/i],
];
// Only in descriptions: names such as "Daily Market" contain these words.
const RECURRING = ['opening hours', /\b(daily|weekdays|weekends)\b/i];
const ORDINAL_CENTURY = /\b\d{1,2}(st|nd|rd|th)[- ]century\b/gi;
// Descriptions stay free of figures; names such as "Sector 17 Plaza" may have them.
function checkText(where, text, { description = true } = {}) {
  const t = text.replace(ORDINAL_CENTURY, '');
  for (const [label, re] of description ? [...RULES, RECURRING] : RULES) if (re.test(t)) fail(`${where}: contains ${label} ("${t.match(re)[0]}")`);
  if (description && /\d/.test(t)) fail(`${where}: contains digits ("${t.match(/\S*\d\S*/)[0]}"); keep descriptions free of figures that can go stale`);
}

const imageFiles = new Set(fs.readdirSync(PHOTOS).filter((f) => f.endsWith('.jpg')));
const manifest = JSON.parse(fs.readFileSync(path.join(PHOTOS, 'manifest.json'), 'utf8'));
const manifestByFile = new Map(manifest.map((m) => [m.file, m]));

const byCity = {};
let total = 0, withImage = 0;
const perCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
const perType = {};
for (const code of curatedCities()) {
  const city = CITIES[code];
  const file = path.join(CURATED, `${code}-suggestions.csv`);
  if (!fs.existsSync(file)) { fail(`missing ${code}-suggestions.csv`); continue; }
  const rows = load(file, COLUMNS);
  byCity[code] = rows;
  const titles = new Set();
  const images = new Set();
  if (rows.length < 12) fail(`${code}: only ${rows.length} rows (expected at least 12)`);
  rows.forEach((r, n) => {
    const id = `${code}-suggestions.csv "${r.title}" (row ${n + 2})`;
    if (r.city !== code) fail(`${id}: city must be ${code}`);
    if (!r.title || r.title.length > 120) fail(`${id}: title missing or too long`);
    if (titles.has(r.title.toLowerCase())) fail(`${id}: duplicate title in city`);
    titles.add(r.title.toLowerCase());
    if (r.description.length < 60 || r.description.length > 400) fail(`${id}: description is ${r.description.length} chars (60-400)`);
    if (r.description.split(/(?<=[.!?])\s+/).length > 3) fail(`${id}: description has more than 3 sentences`);
    checkText(`${id} description`, r.description);
    checkText(`${id} title`, r.title, { description: false });
    if (!CATEGORIES.includes(r.category)) fail(`${id}: unknown category ${r.category}`);
    else perCategory[r.category] += 1;
    if (!(r.type in TYPES)) fail(`${id}: unknown venue type "${r.type}"`);
    else perType[r.type] = (perType[r.type] ?? 0) + 1;
    if (!KINDS.includes(r.kind)) fail(`${id}: kind must be ${KINDS.join('|')}`);
    for (const f of ['venue', 'address', 'locality']) if (!r[f]) fail(`${id}: ${f} is empty`);
    const lat = Number(r.lat), lng = Number(r.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) fail(`${id}: bad coordinates ${r.lat},${r.lng}`);
    else {
      const km = haversineKm(city.lat, city.lng, lat, lng);
      if (km > allowedKm(code, r.kind)) fail(`${id}: ${km.toFixed(1)} km from ${city.name} centre, limit ${allowedKm(code, r.kind)} km for ${r.kind}`);
      const twin = rows.slice(0, n).find((o) => similarity(o.venue, r.venue) >= 80 && haversineKm(lat, lng, Number(o.lat), Number(o.lng)) < 0.3);
      if (twin) fail(`${id}: venue "${r.venue}" is the same place as "${twin.title}"`);
    }
    if (!SOURCE_NOTE.test(r.source_note)) fail(`${id}: unexpected source_note "${r.source_note}"`);
    if (r.image_file) {
      withImage += 1;
      const m = manifestByFile.get(r.image_file);
      if (!imageFiles.has(r.image_file) || !m) fail(`${id}: image_file ${r.image_file} is not in data/photos`);
      else if (r.attribution !== (m.attributionText ?? '')) fail(`${id}: attribution must equal the manifest attributionText`);
      if (images.has(r.image_file)) fail(`${id}: ${r.image_file} is used by another place`);
      images.add(r.image_file);
    } else if (r.attribution) fail(`${id}: attribution without image_file`);
    total += 1;
  });
}

const all = load(path.join(CURATED, 'all-suggestions.csv'), COLUMNS);
const expected = Object.values(byCity).flat();
if (all.length !== expected.length || all.some((r, i) => JSON.stringify(r) !== JSON.stringify(expected[i]))) fail('all-suggestions.csv is not the concatenation of the per-city files');

const hi = load(path.join(CURATED, 'suggestions.hi.csv'), HI_COLUMNS);
const keys = new Set(expected.map((r) => `${r.city}|${r.title}`));
const hiKeys = new Set();
for (const r of hi) {
  const id = `suggestions.hi.csv ${r.city}|${r.title}`;
  hiKeys.add(`${r.city}|${r.title}`);
  if (!keys.has(`${r.city}|${r.title}`)) fail(`${id}: no matching English row`);
  if (r.description_hi.length < 40 || r.description_hi.length > 520) fail(`${id}: Hindi description is ${r.description_hi.length} chars`);
  const deva = (r.description_hi.match(/[\u0900-\u097F]/g) ?? []).length;
  const latin = (r.description_hi.match(/[A-Za-z]/g) ?? []).length;
  if (deva < r.description_hi.length * 0.6 || latin > 0) fail(`${id}: should be written in Devanagari (found ${latin} Latin letters)`);
  if (/https?:|www\.|[₹$]|\d/.test(r.description_hi)) fail(`${id}: Hindi text contains digits, prices or URLs`);
}
for (const k of keys) if (!hiKeys.has(k)) fail(`suggestions.hi.csv: missing Hindi row for ${k}`);
if (hi.length !== expected.length) fail(`suggestions.hi.csv has ${hi.length} rows, expected ${expected.length}`);

console.log(`curated: ${total} rows in ${Object.keys(byCity).length} cities (${Object.entries(byCity).map(([c, r]) => `${c}=${r.length}`).join(' ')}), ${withImage} with a photo, ${hi.length} Hindi rows`);
console.log('per category:', Object.entries(perCategory).map(([k, v]) => `${k}=${v}`).join(' '));
console.log('per type    :', Object.keys(TYPES).filter((t) => perType[t]).map((t) => `${t}=${perType[t]}`).join(' '));
if (errors.length) {
  console.error(`\n${errors.length} problem(s):\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log('verify-curated: OK');
