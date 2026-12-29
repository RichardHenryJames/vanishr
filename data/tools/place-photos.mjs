// Photos of exact places: OpenStreetMap places in data/places that link to Wikidata get that item's main image (P18) from Wikimedia
// Commons, licence-checked like every other photo, as manifest entries of kind "place-osm" (the API attaches them by OSM id).
// Usage: node place-photos.mjs [--only=<file with one osm ref per line>]   (e.g. the imported places, so no unused files are added)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { DATA_DIR, getBinary, getJson, imageInfoForTitles, describePage, licenceAllowed } from './lib.mjs';

const OUT = path.join(DATA_DIR, 'photos');
const MAX_BYTES = 200 * 1024;
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const wanted = only ? new Set(fs.readFileSync(only, 'utf8').split(/\r?\n/).filter(Boolean)) : null;
const BAD = /\b(logo|map|plan|diagram|painting|drawing|sketch|coat of arms|seal|flag|poster|stamp|portrait|bust|statue of)\b|\.(svg|png|gif|tiff?)$/i;
// Items whose Wikidata image was rejected on visual review: not a current photo of that place, or unsuitable as a cover.
const REJECTED = new Set([
  'Q142526', // Yerawada: blurred gate
  'Q5360181', // P. F. Chang's: a branch in the US
  'Q2721827', // Shanker's doll museum: children's faces
  'Q2275530', // Villa Shodhan: a scale model
  'Q3072027', // Film City: a foundation plaque
  'Q5471211', // Fort Geldria: an old plan
  'Q18953525', // Toilet museum: close-up of exhibits
  'Q10981461', // Music Academy: 1940s group photo
  'Q5762124', // Hill Fort: black-and-white archive photo
  'Q5019871', // Calico museum: old advertisement
  'Q3632540', // Seawoods Grand Central: the railway sign, not the mall
  'Q2750027', // Vijay Durg: a painting
  'Q6972778', // Fossil wood park: in Tamil Nadu, not at the mapped Bengaluru place
  'Q3544561', // Bhadra Fort: sepia archive photo
  'Q3634889', // Badkhal Lake: hazy view of the dried bed, unrecognisable as a lake
]);
// Items whose Wikidata image shows the place poorly: this Commons photo of exactly the same place is used instead.
const PREFERRED = {
  Q648548: 'File:Guindy National Park 47 Children Play Area.jpg', // Wikidata image is a close-up of a fence
  Q6968765: 'File:Natesan park Chennai.jpg', // Natesan Park: a bust
  Q19892184: 'File:The Dome of stepwell.jpg', // Jethabhai's Stepwell: looks straight up a dark shaft
};

const places = [];
for (const file of fs.readdirSync(path.join(DATA_DIR, 'places')).filter((f) => f.endsWith('.jsonl.gz'))) {
  const city = file.slice(0, 3);
  for (const line of zlib.gunzipSync(fs.readFileSync(path.join(DATA_DIR, 'places', file))).toString('utf8').split('\n')) {
    if (!line.trim()) continue;
    const e = JSON.parse(line);
    const qid = e.tags?.wikidata?.split(';')[0]?.trim();
    const osmRef = `${e.type}/${e.id}`;
    if (qid && /^Q\d+$/.test(qid) && (!wanted || wanted.has(osmRef))) places.push({ city, osmRef, qid, name: e.tags['name:en'] ?? e.tags.name });
  }
}

const images = new Map(); // qid -> Commons file title
const qids = [...new Set(places.map((p) => p.qid))];
for (let i = 0; i < qids.length; i += 50) {
  const url = `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: 'wbgetentities', ids: qids.slice(i, i + 50).join('|'), props: 'claims', format: 'json' })}`;
  const json = await getJson(url);
  for (const [qid, entity] of Object.entries(json.entities ?? {})) {
    const name = entity.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (name && !BAD.test(name) && !REJECTED.has(qid)) images.set(qid, PREFERRED[qid] ?? `File:${name}`);
  }
}

const infos = new Map();
for (const page of await imageInfoForTitles([...new Set(images.values())], 1280)) {
  const d = describePage(page);
  if (d) infos.set(page.title.replace(/_/g, ' '), d);
}

const hex = ({ r, g, b }) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
const cleanAuthor = (s) => s.replace(/\s*\(\s*talk\s*\)/gi, '').replace(/\s*\d{1,2}:\d{2}, \d{1,2} \w+ \d{4} \(UTC\)/, '').replace(/^User:/i, '').replace(/\s+/g, ' ').trim();
const manifestFile = path.join(OUT, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
const previous = new Map(manifest.filter((m) => m.kind === 'place-osm').map((m) => [m.file, m]));
const entries = [];
const used = new Set();
const retrievedAt = new Date().toISOString().slice(0, 10);

for (const p of places.sort((a, b) => a.osmRef.localeCompare(b.osmRef))) {
  const title = images.get(p.qid)?.replace(/_/g, ' ');
  const d = title && infos.get(title);
  if (!d || used.has(title) || !d.thumbUrl) continue;
  if (d.mime !== 'image/jpeg' || !licenceAllowed(d.license) || d.nonFree === 'true' || d.width < 1000 || d.width < d.height * 1.1 || d.width > d.height * 2.4) continue;
  const author = cleanAuthor(d.artist) || cleanAuthor(d.credit);
  if (!author || author.length < 2 || author.length > 80 || /^(unknown|anonymous)$/i.test(author)) continue;
  used.add(title);
  const file = `osm-${p.qid.toLowerCase()}-01.jpg`;
  const kept = previous.get(file);
  if (kept && kept.sourceUrl === d.pageUrl && fs.existsSync(path.join(OUT, file))) {
    entries.push({ ...kept, osmRef: p.osmRef });
    continue;
  }
  let out;
  try {
    const raw = await getBinary(d.thumbUrl, 'bin');
    for (let quality = 82; quality >= 46; quality -= 6) {
      out = await sharp(raw).rotate().resize({ width: 1280, withoutEnlargement: true }).jpeg({ quality, mozjpeg: true }).toBuffer();
      if (out.length <= MAX_BYTES) break;
    }
  } catch (e) {
    console.warn(`${p.name}: ${e.message}`);
    continue;
  }
  fs.writeFileSync(path.join(OUT, file), out);
  const meta = await sharp(out).metadata();
  const stats = await sharp(out).stats();
  entries.push({
    file, kind: 'place-osm', category: null, place: null, osmRef: p.osmRef, city: p.city, subject: p.name, alt: `${p.name}, photo of this place`,
    width: meta.width, height: meta.height, dominantColor: hex(stats.dominant), sourceUrl: d.pageUrl, author, license: d.license,
    licenseUrl: d.licenseUrl || (d.license === 'Public domain' ? d.pageUrl : ''),
    attributionText: `Photo: ${author} / ${d.license} / Wikimedia Commons`, retrievedAt, sha256: crypto.createHash('sha256').update(out).digest('hex'),
  });
}

const rest = manifest.filter((m) => m.kind !== 'place-osm');
for (const [file] of previous) if (!entries.some((e) => e.file === file)) fs.rmSync(path.join(OUT, file), { force: true });
fs.writeFileSync(manifestFile, JSON.stringify([...rest, ...entries], null, 2) + '\n');

const attributionFile = path.join(OUT, 'ATTRIBUTION.md');
const marker = '\n## Exact places from Wikidata\n';
const base = fs.readFileSync(attributionFile, 'utf8').split(marker)[0];
const rows = entries.map((m) => `| \`${m.file}\` | ${m.subject.replace(/\|/g, '/')} | ${m.author.replace(/\|/g, '/')} | [${m.license}](${m.licenseUrl}) | [Wikimedia Commons](${m.sourceUrl.replace(/ /g, '%20')}) |`);
fs.writeFileSync(attributionFile, `${base}${marker}\n| File | Subject | Photographer | Licence | Source |\n|---|---|---|---|---|\n${rows.join('\n')}\n`);
const bytes = entries.reduce((s, m) => s + fs.statSync(path.join(OUT, m.file)).size, 0);
console.log(`${places.length} places with Wikidata, ${images.size} with an image, ${entries.length} photos (${(bytes / 1024 / 1024).toFixed(1)} MB)`);
