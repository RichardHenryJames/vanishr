// Add reviewed generated pictures to data/photos and manifest.json (kind "place", ai true). Then run build-photos.mjs and
// build-curated.mjs. Input: result files of the form { "done": [{ "key": "blr|venue name", "slug", "path", "prompt" }] }.
// Usage: node add-generated.mjs [--skip=<file with one key per line>] results.json [results.json ...]
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './lib.mjs';
import { encodePhoto, describeFile } from './encode.mjs';
import { CITIES, curatedCities, loadPlaces } from './cities.mjs';

function csv(text) {
  const lines = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { lines.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { lines.at(-1).push(cell.replace(/\r$/, '')); cell = ''; lines.push([]); }
    else cell += c;
  }
  return lines.filter((l) => l.length > 1);
}

const OUT = path.join(DATA_DIR, 'photos');
const args = process.argv.slice(2);
const skipFile = args.find((a) => a.startsWith('--skip='))?.slice('--skip='.length);
const skip = new Set(skipFile ? fs.readFileSync(skipFile, 'utf8').split(/\r?\n/).filter(Boolean) : []);
// A picture redone later replaces the earlier one for the same place.
const results = [...new Map(args.filter((a) => !a.startsWith('--')).flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')).done)
  .map((r) => [r.key, r])).values()];

// Each result names a curated row by city and venue; the row gives the place's title and its photo slot, if it asks for one.
const rows = new Map();
for (const code of curatedCities()) {
  const [head, ...lines] = csv(fs.readFileSync(path.join(DATA_DIR, 'curated', `${code}-suggestions.csv`), 'utf8'));
  const slots = new Map(loadPlaces(code).map((p) => [p.title, p.photo]));
  for (const r of lines.map((l) => Object.fromEntries(head.map((h, i) => [h, l[i] ?? ''])))) {
    rows.set(`${code}|${r.venue.toLowerCase()}`, { code, title: r.title, slot: slots.get(r.title) });
  }
}

const manifestFile = path.join(OUT, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
const retrievedAt = new Date().toISOString().slice(0, 10);
let added = 0;
for (const { key, slug, path: source, prompt } of results) {
  if (skip.has(key)) continue;
  const row = rows.get(key);
  if (!row) throw new Error(`No curated place for ${key}`);
  const place = row.slot ?? slug;
  const file = `${place}-01.jpg`;
  const { data, quality } = await encodePhoto(source, {});
  fs.writeFileSync(path.join(OUT, file), data);
  const { width, height, dominantColor, sha256 } = await describeFile(data);
  const name = row.title.replace(/\s*\(.*?\)/g, '');
  const entry = {
    file, kind: 'place', category: null, place, city: row.code, subject: name, alt: `${name}, ${CITIES[row.code].name}`,
    width, height, dominantColor, sourceUrl: null, author: 'IRL Around', license: 'own', licenseUrl: '', attributionText: null,
    retrievedAt, sha256, quality, ai: true, model: 'image_generation tool', prompt,
  };
  const at = manifest.findIndex((m) => m.file === file);
  if (at >= 0 && !manifest[at].ai) throw new Error(`${file} is a real photo; it stays`);
  if (at >= 0) manifest[at] = entry;
  else manifest.push(entry);
  added++;
}
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
console.log(`${added} generated pictures added, ${results.length - added} skipped`);
