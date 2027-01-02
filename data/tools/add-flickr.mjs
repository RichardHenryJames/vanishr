// Add reviewed, freely licensed Flickr photos of places to data/photos and manifest.json (kind "place", flickr true). Then
// run build-photos.mjs and build-curated.mjs.
// Input: [{ "key": "blr|venue name", "page": "https://www.flickr.com/photos/...", "url": "<largest image>", "author",
//           "license": "CC BY 2.0", "licenseUrl", "alt", "crop"?: [left, top, width, height] }]
// Usage: node add-flickr.mjs picks.json
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, getBinary, licenceAllowed } from './lib.mjs';
import { cropped, encodePhoto, describeFile } from './encode.mjs';
import { curatedRows, slugOf } from './rows.mjs';

const OUT = path.join(DATA_DIR, 'photos');
const picks = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const rows = curatedRows();
const manifestFile = path.join(OUT, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
const retrievedAt = new Date().toISOString().slice(0, 10);

for (const p of picks) {
  const row = rows.get(p.key);
  if (!row) throw new Error(`No curated place for ${p.key}`);
  if (!/^https:\/\/www\.flickr\.com\/photos\/[^/]+\/\d+/.test(p.page)) throw new Error(`${p.key}: not a Flickr photo page: ${p.page}`);
  if (!licenceAllowed(p.license)) throw new Error(`${p.key}: licence "${p.license}" not allowed`);
  if (!p.author) throw new Error(`${p.key}: no author`);
  const place = row.slot ?? slugOf(row.title, row.code);
  const file = `${place}-01.jpg`;
  const at = manifest.findIndex((m) => m.file === file);
  if (at >= 0 && !manifest[at].ai && !manifest[at].flickr) throw new Error(`${file} already has a photo`);
  const { data, quality } = await encodePhoto(await cropped(await getBinary(p.url, 'flickr'), p.crop), {});
  fs.writeFileSync(path.join(OUT, file), data);
  const { width, height, dominantColor, sha256 } = await describeFile(data);
  const name = row.title.replace(/\s*\(.*?\)/g, '');
  const entry = {
    file, kind: 'place', category: null, place, city: row.code, subject: name, alt: p.alt, width, height, dominantColor,
    sourceUrl: p.page, author: p.author, license: p.license, licenseUrl: p.licenseUrl, attributionText: `Photo: ${p.author} / ${p.license} / Flickr`,
    retrievedAt, sha256, quality, flickr: true, ...(p.crop ? { crop: p.crop } : {}),
  };
  if (at >= 0) manifest[at] = entry;
  else manifest.push(entry);
  console.log(`${file} ${width}x${height} ${p.license} | ${p.author}`);
}
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
