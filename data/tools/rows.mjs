// Curated rows by "<city>|<venue name>", with each row's title and the photo slot its list entry asks for, if any. Used by
// the tools that add pictures outside the Commons selection (add-flickr.mjs, add-generated.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './lib.mjs';
import { curatedCities, loadPlaces } from './cities.mjs';

export function csv(text) {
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

export function curatedRows() {
  const rows = new Map();
  for (const code of curatedCities()) {
    const [head, ...lines] = csv(fs.readFileSync(path.join(DATA_DIR, 'curated', `${code}-suggestions.csv`), 'utf8'));
    const slots = new Map(loadPlaces(code).map((p) => [p.title, p.photo]));
    for (const r of lines.map((l) => Object.fromEntries(head.map((h, i) => [h, l[i] ?? ''])))) {
      rows.set(`${code}|${r.venue.toLowerCase()}`, { code, title: r.title, slot: slots.get(r.title), image: r.image_file });
    }
  }
  return rows;
}

export const slugOf = (title, code) => `${title.replace(/\s*\(.*?\)/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}-${code}`;
