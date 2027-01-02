// Verify data/photos: every manifest entry has an existing file with the stated size, dimensions and sha256, an allowed licence and a display-ready
// attribution; photos are 1200-1600 px on the long edge, encoded at quality 72+ and at most 450 KB.
// Entries marked "ai" are our own generated pictures (category, type, or a business with no free photo): no source page and no
// credit, but the model and prompt are recorded. No two places may show the same picture.
// Usage: node verify-photos.mjs [--online]     (--online re-checks every licence against the Wikimedia Commons API, 1 request/second)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { DATA_DIR, imageInfoForTitles, describePage, licenceAllowed } from './lib.mjs';
import { MAX_EDGE, MAX_BYTES, MIN_QUALITY } from './encode.mjs';
import { CITIES, CATEGORIES } from './cities.mjs';

const PHOTOS = path.join(DATA_DIR, 'photos');
const MIN_EDGE = 1200;
const online = process.argv.includes('--online');
const errors = [];
const fail = (m) => errors.push(m);

const manifest = JSON.parse(fs.readFileSync(path.join(PHOTOS, 'manifest.json'), 'utf8'));
if (!Array.isArray(manifest) || !manifest.length) throw new Error('manifest.json must be a non-empty array');
const attribution = fs.existsSync(path.join(PHOTOS, 'ATTRIBUTION.md')) ? fs.readFileSync(path.join(PHOTOS, 'ATTRIBUTION.md'), 'utf8') : (fail('ATTRIBUTION.md missing'), '');

const FIELDS = ['file', 'kind', 'category', 'place', 'city', 'subject', 'alt', 'width', 'height', 'dominantColor', 'sourceUrl', 'author', 'license', 'licenseUrl', 'attributionText', 'retrievedAt', 'sha256'];
const seen = new Set();
const osmRefs = new Set();
// The loader stores identical files once, so a stand-in that is byte-identical to a place photo would label the place's own photo "representative".
const standInHashes = new Set(manifest.filter((m) => m.kind === 'category' || m.kind === 'type').map((m) => m.sha256));
let total = 0;
const perCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
const perCity = Object.fromEntries(Object.keys(CITIES).map((c) => [c, 0]));

for (const m of manifest) {
  const id = m.file ?? '(no file)';
  for (const f of FIELDS) if (!(f in m)) fail(`${id}: missing field ${f}`);
  if (seen.has(m.file)) fail(`${id}: duplicate file`);
  seen.add(m.file);
  if (!/^[a-z0-9-]+-\d\d\.jpg$/.test(m.file)) fail(`${id}: file name must be <slug>-<nn>.jpg`);
  if (m.kind === 'category') {
    if (!CATEGORIES.includes(m.category)) fail(`${id}: unknown category ${m.category}`);
    else perCategory[m.category] += 1;
    if (m.place !== null || m.city !== null) fail(`${id}: category images need place=null and city=null`);
    if (!m.file.startsWith(`${m.category}-`)) fail(`${id}: name does not match category`);
  } else if (m.kind === 'place') {
    if (!m.place || m.category !== null) fail(`${id}: place images need a place slug and category=null`);
    if (!CITIES[m.city]) fail(`${id}: unknown city ${m.city}`);
    else perCity[m.city] += 1;
    if (m.place && !m.file.startsWith(`${m.place}-`)) fail(`${id}: name does not match place`);
  } else if (m.kind === 'type') {
    if (!m.type || m.category !== null || m.place !== null) fail(`${id}: type images need a venue type, category=null and place=null`);
    if (m.type && !m.file.startsWith(`type-${m.type.replace(/_/g, '-')}-`)) fail(`${id}: name does not match type`);
  } else if (m.kind === 'place-osm') {
    if (!/^(node|way|relation)\/\d+$/.test(m.osmRef ?? '')) fail(`${id}: place-osm images need an osmRef like node/123`);
    if (osmRefs.has(m.osmRef)) fail(`${id}: ${m.osmRef} already has a photo`);
    osmRefs.add(m.osmRef);
  } else fail(`${id}: kind must be category, type, place or place-osm`);
  if ((m.kind === 'place' || m.kind === 'place-osm') && standInHashes.has(m.sha256)) fail(`${id}: same file as a representative photo`);
  if (!m.alt || m.alt.length < 10) fail(`${id}: alt text too short`);
  if (!/^#[0-9a-f]{6}$/.test(m.dominantColor ?? '')) fail(`${id}: bad dominantColor`);
  if (m.ai) {
    if (m.kind === 'place-osm') fail(`${id}: generated pictures are not for OpenStreetMap places`);
    if (m.sourceUrl !== null || m.attributionText !== null || m.license !== 'own' || m.author !== 'IRL Around') fail(`${id}: ai entries need sourceUrl=null, attributionText=null, license "own" and author "IRL Around"`);
    if (!m.model || !m.prompt) fail(`${id}: ai entries need model and prompt`);
  } else if (m.flickr) {
    if (m.kind !== 'place') fail(`${id}: Flickr photos are only for curated places`);
    if (!/^https:\/\/www\.flickr\.com\/photos\/[^/]+\/\d+/.test(m.sourceUrl ?? '')) fail(`${id}: sourceUrl must be a Flickr photo page`);
    if (!licenceAllowed(m.license)) fail(`${id}: licence "${m.license}" is not allowed`);
    if (!/^https?:\/\/creativecommons\.org\//.test(m.licenseUrl ?? '')) fail(`${id}: licenseUrl "${m.licenseUrl}" missing or unexpected`);
    if (!m.author) fail(`${id}: author missing`);
    if (!(m.attributionText ?? '').includes(m.author) || !m.attributionText.includes(m.license) || !m.attributionText.includes('Flickr')) fail(`${id}: attributionText must name author, licence and Flickr`);
    if (!(m.quality >= MIN_QUALITY)) fail(`${id}: encoded below quality ${MIN_QUALITY} (rebuild it)`);
  } else {
    if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(m.sourceUrl ?? '')) fail(`${id}: sourceUrl must be a Commons file page`);
    if (!licenceAllowed(m.license)) fail(`${id}: licence "${m.license}" is not allowed`);
    if (!/^https?:\/\/(creativecommons\.org|www\.wikimedia\.org|commons\.wikimedia\.org)\//.test(m.licenseUrl ?? '')) fail(`${id}: licenseUrl "${m.licenseUrl}" missing or unexpected`);
    if (!m.author || m.author.length < 2 || /^(unknown|anonymous|n\/a)$/i.test(m.author)) fail(`${id}: author missing`);
    if (!(m.attributionText ?? '').includes(m.author) || !m.attributionText.includes(m.license) || !m.attributionText.includes('Wikimedia Commons')) fail(`${id}: attributionText must name author, licence and Wikimedia Commons`);
    if (!(m.quality >= MIN_QUALITY)) fail(`${id}: encoded below quality ${MIN_QUALITY} (rebuild it)`);
  }
  if (!/^\d{4}-\d{2}-\d{2}/.test(m.retrievedAt ?? '')) fail(`${id}: retrievedAt must be an ISO date`);
  if (!attribution.includes(`\`${m.file}\``)) fail(`${id}: not listed in ATTRIBUTION.md`);

  const file = path.join(PHOTOS, m.file);
  if (!fs.existsSync(file)) {
    fail(`${id}: file does not exist`);
    continue;
  }
  const buf = fs.readFileSync(file);
  total += buf.length;
  if (buf.length > MAX_BYTES) fail(`${id}: ${buf.length} bytes is too large`);
  if (crypto.createHash('sha256').update(buf).digest('hex') !== m.sha256) fail(`${id}: sha256 mismatch`);
  const meta = await sharp(buf).metadata();
  if (meta.format !== 'jpeg') fail(`${id}: not a JPEG`);
  if (meta.width !== m.width || meta.height !== m.height) fail(`${id}: dimensions ${meta.width}x${meta.height} differ from manifest ${m.width}x${m.height}`);
  // Flickr's standard large size is 1024 px
  if (Math.max(meta.width, meta.height) < (m.flickr ? 1000 : MIN_EDGE) && !m.ai) fail(`${id}: long edge ${Math.max(meta.width, meta.height)} < ${m.flickr ? 1000 : MIN_EDGE}`);
  if (Math.max(meta.width, meta.height) > MAX_EDGE) fail(`${id}: long edge ${Math.max(meta.width, meta.height)} > ${MAX_EDGE}`);
  if (meta.width < meta.height) fail(`${id}: portrait image (landscape expected)`);
  if (meta.exif || meta.xmp || meta.iptc) fail(`${id}: still carries metadata`);
}

for (const f of fs.readdirSync(PHOTOS)) if (f.endsWith('.jpg') && !seen.has(f)) fail(`${f}: file is not in manifest.json`);

// One picture, one place: the only entries that may share a picture are a curated place and the OpenStreetMap listing of the same
// place. Near copies (the same shot re-uploaded or resized) count as the same picture: their difference hash and their tiny
// thumbnail both barely change, while two different smooth scenes (say two sunsets over water) differ in brightness.
const placed = manifest.filter((m) => (m.kind === 'place' || m.kind === 'place-osm') && fs.existsSync(path.join(PHOTOS, m.file)));
const prints = await Promise.all(placed.map(async (m) => {
  const px = await sharp(path.join(PHOTOS, m.file)).greyscale().resize(17, 16, { fit: 'fill' }).raw().toBuffer();
  const thumb = await sharp(path.join(PHOTOS, m.file)).greyscale().resize(32, 32, { fit: 'fill' }).raw().toBuffer();
  let bits = 0n;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) bits = (bits << 1n) | (px[y * 17 + x] > px[y * 17 + x + 1] ? 1n : 0n);
  return { bits, thumb };
}));
const looksAlike = (a, b) => (a.bits ^ b.bits).toString(2).split('1').length - 1 <= 20 && a.thumb.reduce((s, v, i) => s + Math.abs(v - b.thumb[i]), 0) / a.thumb.length <= 8;
const samePlace = (a, b) => a.city === b.city && new Set([a.kind, b.kind]).size === 2;
for (let i = 0; i < placed.length; i++) {
  for (let j = i + 1; j < placed.length; j++) {
    const a = placed[i], b = placed[j];
    const same = a.sha256 === b.sha256 || (a.sourceUrl && a.sourceUrl === b.sourceUrl) || looksAlike(prints[i], prints[j]);
    if (same && !samePlace(a, b)) fail(`${a.file} and ${b.file}: the same picture on two places`);
  }
}
for (const [c, n] of Object.entries(perCategory)) if (n < 3) fail(`category ${c} has ${n} images (need >= 3)`);
for (const [c, n] of Object.entries(perCity)) if (n < 6) fail(`city ${c} has ${n} landmark images (need >= 6)`);

if (online) {
  const infos = new Map();
  const commons = manifest.filter((m) => !m.ai && !m.flickr);
  const titleOf = (m) => decodeURIComponent(m.sourceUrl.split('/wiki/')[1]).replace(/_/g, ' ');
  for (const page of await imageInfoForTitles(commons.map(titleOf))) {
    const d = describePage(page);
    if (d) infos.set(page.title, d);
  }
  for (const m of commons) {
    const d = infos.get(titleOf(m));
    if (!d) fail(`${m.file}: Commons page not found (deleted?)`);
    else if (d.license !== m.license) fail(`${m.file}: Commons now says "${d.license}", manifest says "${m.license}"`);
  }
  console.log(`online licence re-check done for ${commons.length} files`);
}

console.log(`photos: ${manifest.length} files, ${(total / 1024 / 1024).toFixed(1)} MB`);
console.log('per category:', Object.entries(perCategory).map(([k, v]) => `${k}=${v}`).join(' '));
console.log('per city    :', Object.entries(perCity).map(([k, v]) => `${k}=${v}`).join(' '));
if (errors.length) {
  console.error(`\n${errors.length} problem(s):\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log('verify-photos: OK');
