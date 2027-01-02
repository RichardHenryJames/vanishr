// Photos of exact places, as manifest entries of kind "place-osm" (the API attaches them by OSM id). OpenStreetMap places in
// data/places that link to Wikidata get that item's main image (P18) from Wikimedia Commons; osm-picks.json adds hand-reviewed
// Commons photos for other places (and overrides the Wikidata image). Everything is licence-checked like every other photo.
// Usage: node place-photos.mjs [--current] [--only=<file with one osm ref per line>]
//   --current  Wikidata photos only for places already in the manifest   --only  for the listed places (e.g. the imported ones)
//   Without either, every place in data/places with a Wikidata image is added. Picks are always included.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { TOOLS_DIR, DATA_DIR, getBinary, getJson, imageInfoForTitles, describePage, licenceAllowed } from './lib.mjs';
import { MAX_BYTES, MIN_QUALITY, SOURCE_WIDTH, cropped, encodePhoto, describeFile } from './encode.mjs';

const OUT = path.join(DATA_DIR, 'photos');
const MIN_SOURCE = 1200; // long edge of the original, in pixels
const manifestFile = path.join(OUT, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const current = process.argv.includes('--current');
const wanted = only || current
  ? new Set([...(only ? fs.readFileSync(only, 'utf8').split(/\r?\n/).filter(Boolean) : []), ...(current ? manifest.filter((m) => m.kind === 'place-osm').map((m) => m.osmRef) : [])])
  : null;
// { "node/123": { "title": "File:....jpg", "name": "Place", "why": "what proves it is this place", "crop": [left, top, width, height] (optional) } }
const PICKS = JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, 'osm-picks.json'), 'utf8'));
// Elements whose Wikidata image cannot be verified to show the mapped place (their Wikidata item is otherwise fine).
const REJECTED_REFS = new Set([
  'node/2127352566', // Elephanta "Cave 3": the image is the cave complex, not verifiably this cave
  'way/80439686', // National Zoological Park: a signboard, or a tree-lined path nothing in which says zoo
  'way/211772507', // Vivekanandar Illam: a tiny building far off across the sand
  'node/310504179', // Ambedkar Memorial: the only photo carries a photographer's watermark
]);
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
  'Q16931856', // Lahori Gate: the image is the Red Fort's Lahore Gate, not the old-city gate mapped 2 km away
  'Q4858263', // Barakhamba: a different monument of the same name, 6 km from the mapped tomb
  'Q8048119', // Yamuna Sports Complex: the image is Jawaharlal Nehru Stadium
  'Q17081761', // Siri Fort Auditorium: behind a fence, with a passer-by's head in the corner
  'Q5250803', // Deer Park: overexposed path; no usable photo of the park on Commons
  'Q7338999', // Riwa Fort: an unrecognisable walled yard
  'Q60754378', // Talao Pali: the lake is hidden behind leaves
  'Q6214734', // Jogeshwari Caves: a dim, noisy interior
  'Q7458299', // Sewri Fort: mid-restoration, looks like a building site
  'Q31509', // Taraporewala Aquarium: the facade replaced in 2015, and watermarked
  'Q15217115', // Experimental Theatre: not this theatre
  'Q6372818', // Karnala Bird Sanctuary: nothing shows the sanctuary
  'Q3346440', // Alipore Zoo: only the zoo's library building
  'Q5765170', // Himayat Sagar: dim, noisy phone shot, the lake a thin strip
  'Q6872013', // Mir Alam Tank: a weed-choked stream, not the reservoir
  'Q3764208', // State Library: covered in scaffolding
  'Q5073228', // Chaplin Theatre: the building was demolished
  'Q4916535', // Birla Planetarium, Chennai: only the campus gate
  'Q3364809', // National Zoological Park: a signboard close-up
  'Q3350092', // Vivekananda House: a tiny building far off across the sand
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
    const osmRef = `${e.type}/${e.id}`;
    const tag = e.tags?.wikidata?.split(';')[0]?.trim();
    const qid = tag && /^Q\d+$/.test(tag) && (!wanted || wanted.has(osmRef)) ? tag : null;
    if (qid || PICKS[osmRef]) places.push({ city, osmRef, qid, name: e.tags['name:en'] ?? e.tags.name });
  }
}
const unknown = Object.keys(PICKS).filter((ref) => !places.some((p) => p.osmRef === ref));
if (unknown.length) console.warn(`osm-picks.json: not in data/places, skipped: ${unknown.join(', ')}`);

const images = new Map(); // qid -> Commons file title
const qids = [...new Set(places.flatMap((p) => (p.qid ? [p.qid] : [])))];
for (let i = 0; i < qids.length; i += 50) {
  const url = `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: 'wbgetentities', ids: qids.slice(i, i + 50).join('|'), props: 'claims', format: 'json' })}`;
  const json = await getJson(url);
  for (const [qid, entity] of Object.entries(json.entities ?? {})) {
    const name = entity.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (name && !BAD.test(name) && !REJECTED.has(qid)) images.set(qid, PREFERRED[qid] ?? `File:${name}`);
  }
}

const infos = new Map();
for (const page of await imageInfoForTitles([...new Set([...images.values(), ...Object.values(PICKS).map((p) => p.title)])], SOURCE_WIDTH)) {
  const d = describePage(page);
  if (d) infos.set(page.title.replace(/_/g, ' '), d);
}

const cleanAuthor = (s) => s.replace(/\s*\(\s*talk\s*\)/gi, '').replace(/\s*\d{1,2}:\d{2}, \d{1,2} \w+ \d{4} \(UTC\)/, '').replace(/^User:/i, '').replace(/\s+/g, ' ').trim();
// Check every pick before touching data/photos, so a file that was deleted or re-licensed on Commons cannot leave a half-built folder.
const broken = places.flatMap(({ osmRef }) => {
  const pick = PICKS[osmRef];
  if (!pick) return [];
  const d = infos.get(pick.title.replace(/_/g, ' '));
  if (!d?.thumbUrl) return [`${osmRef} ${pick.title}: no Commons record`];
  if (d.mime !== 'image/jpeg' || !licenceAllowed(d.license) || d.nonFree === 'true') return [`${osmRef} ${pick.title}: ${d.mime}, licence "${d.license}" not allowed`];
  if (Math.max(d.width, d.height) < MIN_SOURCE) return [`${osmRef} ${pick.title}: only ${d.width}x${d.height}`];
  return pick.author || cleanAuthor(d.artist) || cleanAuthor(d.credit) ? [] : [`${osmRef} ${pick.title}: no author`];
});
if (broken.length) throw new Error(`Fix osm-picks.json first:\n${broken.join('\n')}`);

const previous = new Map(manifest.filter((m) => m.kind === 'place-osm').map((m) => [m.file, m]));
const entries = [];
const used = new Set();
const retrievedAt = new Date().toISOString().slice(0, 10);

for (const p of places.sort((a, b) => a.osmRef.localeCompare(b.osmRef))) {
  const pick = PICKS[p.osmRef];
  const title = (pick ? pick.title : REJECTED_REFS.has(p.osmRef) ? null : images.get(p.qid))?.replace(/_/g, ' ');
  const d = title && infos.get(title);
  if (!d?.thumbUrl) continue;
  // Picks were reviewed by eye; Wikidata images must also be large, landscape and not already used for another place.
  if (!pick && (used.has(title) || d.mime !== 'image/jpeg' || !licenceAllowed(d.license) || d.nonFree === 'true' || d.width < MIN_SOURCE || d.width < d.height * 1.1 || d.width > d.height * 2.4)) continue;
  const author = pick?.author || cleanAuthor(d.artist) || cleanAuthor(d.credit);
  if (!pick && (!author || author.length < 2 || author.length > 80 || /^(unknown|anonymous)$/i.test(author))) continue;
  used.add(title);
  const file = pick ? `osm-${p.osmRef[0]}${p.osmRef.split('/')[1]}-01.jpg` : `osm-${p.qid.toLowerCase()}-01.jpg`;
  const kept = previous.get(file);
  if (kept && kept.sourceUrl === d.pageUrl && String(kept.crop ?? '') === String(pick?.crop ?? '') && kept.quality >= MIN_QUALITY && fs.existsSync(path.join(OUT, file)) && fs.statSync(path.join(OUT, file)).size <= MAX_BYTES) {
    entries.push({ ...kept, osmRef: p.osmRef });
    continue;
  }
  let encoded;
  try {
    encoded = await encodePhoto(await cropped(await getBinary(d.thumbUrl, 'bin'), pick?.crop));
  } catch (e) {
    if (pick) throw e;
    console.warn(`${p.name}: ${e.message}`);
    continue;
  }
  fs.writeFileSync(path.join(OUT, file), encoded.data);
  const { width, height, dominantColor, sha256 } = await describeFile(encoded.data);
  entries.push({
    file, kind: 'place-osm', category: null, place: null, osmRef: p.osmRef, city: p.city, subject: p.name, alt: `${p.name}, photo of this place`,
    width, height, dominantColor, sourceUrl: d.pageUrl, author, license: d.license,
    licenseUrl: d.licenseUrl || (d.license === 'Public domain' ? d.pageUrl : ''),
    attributionText: `Photo: ${author} / ${d.license} / Wikimedia Commons`, retrievedAt, sha256, quality: encoded.quality,
    ...(pick?.crop ? { crop: pick.crop } : {}),
  });
}

const rest = manifest.filter((m) => m.kind !== 'place-osm');
for (const [file] of previous) if (!entries.some((e) => e.file === file)) fs.rmSync(path.join(OUT, file), { force: true });
fs.writeFileSync(manifestFile, JSON.stringify([...rest, ...entries], null, 2) + '\n');

const attributionFile = path.join(OUT, 'ATTRIBUTION.md');
const base = fs.readFileSync(attributionFile, 'utf8').split(/\n## Exact places[^\n]*\n/)[0];
const rows = entries.map((m) => `| \`${m.file}\` | ${m.subject.replace(/\|/g, '/')} | ${m.author.replace(/\|/g, '/')} | [${m.license}](${m.licenseUrl}) | [Wikimedia Commons](${m.sourceUrl.replace(/ /g, '%20')}) |`);
fs.writeFileSync(attributionFile, `${base}\n## Exact places (OpenStreetMap)\n\n| File | Subject | Photographer | Licence | Source |\n|---|---|---|---|---|\n${rows.join('\n')}\n`);
const bytes = entries.reduce((s, m) => s + fs.statSync(path.join(OUT, m.file)).size, 0);
console.log(`${qids.length} Wikidata items, ${images.size} with an image, ${Object.keys(PICKS).length} picks, ${entries.length} photos (${(bytes / 1024 / 1024).toFixed(1)} MB)`);
