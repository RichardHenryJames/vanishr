// Build data/photos from the reviewed selection: re-verify each file's licence on Commons, download the 1920 px rendition,
// re-encode with sharp (metadata stripped), then write manifest.json and ATTRIBUTION.md.
// Category and type photos become 1200x800 and aim for 120 KB; landmark ("place") photos are 1400 px wide, at most 200 KB.
// Usage: node build-photos.mjs          (reads selection.json + slots.json + slots-types.json; downloads are cached in cache/bin)
// Entries that are already within these limits are left untouched, as are place-osm entries (place-photos.mjs) and "ai" entries.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { TOOLS_DIR, DATA_DIR, getBinary, imageInfoForTitles, describePage, licenceAllowed } from './lib.mjs';
import { CITIES } from './cities.mjs';

const SHARED_TARGET_BYTES = 120 * 1024; // category and type photos are many; keep them light
const MAX_BYTES = 200 * 1024;
// Tried in order until the target is met; the last two soften very fine detail (foliage, crowds) that JPEG stores poorly.
const ENCODINGS = [[80], [74], [68], [62], [56], [50], [52, 0.6], [46, 0.8]];
const OUT = path.join(DATA_DIR, 'photos');
const slots = ['slots.json', 'slots-types.json'].flatMap((f) => JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, f), 'utf8')));
const selection = JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, 'selection.json'), 'utf8'));
const slotById = new Map(slots.map((s) => [s.id, s]));
const manifestFile = path.join(OUT, 'manifest.json');
const previous = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : [];
const unchanged = new Map(previous.map((m) => [m.file, m]));
const generated = new Map(previous.filter((m) => m.ai).map((m) => [m.file, m]));

for (const id of Object.keys(selection)) if (!slotById.has(id)) throw new Error(`selection.json has unknown slot ${id}`);

const titles = Object.values(selection).flat().map((p) => p.title);
const infos = new Map();
for (const page of await imageInfoForTitles(titles, 1920)) {
  const d = describePage(page);
  if (d) infos.set(page.title, d);
}

// Check every pick before touching data/photos, so a file whose licence changed on Commons cannot leave a half-built folder.
const rejected = titles.flatMap((t) => {
  const d = infos.get(t);
  if (!d) return [`${t}: no Commons record`];
  if (!licenceAllowed(d.license)) return [`${t}: licence "${d.license}" not allowed`];
  return d.nonFree === 'true' ? [`${t}: flagged non-free`] : [];
});
if (rejected.length) throw new Error(`Fix selection.json first:\n${rejected.join('\n')}`);

fs.mkdirSync(OUT, { recursive: true });

const retrievedAt = new Date().toISOString().slice(0, 10);
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const hex = ({ r, g, b }) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
// Commons "Artist" fields often carry wiki boilerplate (talk links, signature timestamps, "The original uploader was ...").
const cleanAuthor = (s) =>
  s
    .replace(/\s*\(\s*talk\s*\)/gi, '')
    .replace(/\s*\d{1,2}:\d{2}, \d{1,2} \w+ \d{4} \(UTC\)/, '')
    .replace(/^The original uploader was (.+?)\s*\.?$/i, '$1')
    .replace(/^User:/i, '')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+/g, ' ')
    .trim();

const manifest = [];
for (const slot of slots) {
  const picks = selection[slot.id];
  if (!picks?.length) continue;
  let n = 0;
  for (const pick of picks) {
    const d = infos.get(pick.title);
    const author = pick.author || cleanAuthor(d.artist) || cleanAuthor(d.credit);
    if (!author) throw new Error(`No author for ${pick.title}`);
    n += 1;
    const file = `${slot.id}-${String(n).padStart(2, '0')}.jpg`;
    if (generated.has(file)) continue;
    const shared = slot.kind !== 'place';
    const kept = unchanged.get(file);
    // The hash check also redoes files that a run which stopped half-way rewrote without saving the manifest.
    const current = kept && fs.existsSync(path.join(OUT, file)) ? fs.readFileSync(path.join(OUT, file)) : null;
    if (current && kept.sourceUrl === d.pageUrl && kept.alt === pick.alt && sha256(current) === kept.sha256 && current.length <= MAX_BYTES && (!shared || (kept.width === 1200 && kept.height === 800))) {
      manifest.push(kept);
      continue;
    }
    let raw = await getBinary(d.thumbUrl, 'bin');
    // "crop": [left, top, width, height] as fractions of the source, e.g. to make a landscape-safe picture from a portrait photo of a tower.
    if (pick.crop) {
      const upright = await sharp(raw).rotate().toBuffer();
      const { width, height } = await sharp(upright).metadata();
      const [x, y, w, h] = pick.crop;
      raw = await sharp(upright).extract({ left: Math.round(x * width), top: Math.round(y * height), width: Math.round(w * width), height: Math.round(h * height) }).toBuffer();
    }
    const target = shared ? SHARED_TARGET_BYTES : MAX_BYTES;
    const size = shared ? { width: 1200, height: 800, fit: 'cover' } : { width: 1400, withoutEnlargement: true };
    let quality, out;
    for (const [q, sigma] of ENCODINGS) {
      quality = q;
      const image = sharp(raw).rotate().resize(size);
      out = await (sigma ? image.blur(sigma) : image).jpeg({ quality, mozjpeg: true }).toBuffer();
      if (out.length <= target) break;
    }
    if (out.length > MAX_BYTES) throw new Error(`${file} is still ${out.length} bytes at q${quality}`);
    fs.writeFileSync(path.join(OUT, file), out);
    const meta = await sharp(out).metadata();
    const stats = await sharp(out).stats();
    manifest.push({
      file,
      kind: slot.kind,
      category: slot.kind === 'category' ? slot.id : null,
      place: slot.kind === 'place' ? slot.id : null,
      ...(slot.kind === 'type' ? { type: slot.type } : {}),
      ...(slot.type === 'other' ? { pools: ['default'] } : {}),
      city: slot.city,
      subject: slot.subject,
      alt: pick.alt,
      width: meta.width,
      height: meta.height,
      dominantColor: hex(stats.dominant),
      sourceUrl: d.pageUrl,
      author,
      license: d.license,
      // Commons gives no licence URL for public-domain files; link the file page, which states why it is in the public domain.
      licenseUrl: d.licenseUrl || (d.license === 'Public domain' ? d.pageUrl : ''),
      attributionText: `Photo: ${author} / ${d.license} / Wikimedia Commons`,
      retrievedAt,
      sha256: sha256(out),
    });
    console.log(`${file} ${meta.width}x${meta.height} ${(out.length / 1024).toFixed(0)} KB q${quality} ${d.license} | ${author}`);
  }
}
// Photos of exact OpenStreetMap places are added by place-photos.mjs, and "ai" entries are maintained by hand; keep both.
manifest.push(...previous.filter((m) => (m.kind === 'place-osm' || m.ai) && fs.existsSync(path.join(OUT, m.file))));
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.jpg') && !manifest.some((m) => m.file === f)) fs.unlinkSync(path.join(OUT, f));
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');

const section = (title, rows) =>
  rows.length ? `## ${title}\n\n| File | Subject | Photographer | Licence | Source |\n|---|---|---|---|---|\n${rows.map((m) => `| \`${m.file}\` | ${m.subject} | ${m.author.replace(/\|/g, '/')} | [${m.license}](${m.licenseUrl}) | [Wikimedia Commons](${m.sourceUrl.replace(/ /g, '%20')}) |`).join('\n')}\n` : '';
const own = manifest.filter((m) => m.ai);
const credited = manifest.filter((m) => !m.ai);
const md = [
  '# Photo credits',
  '',
  `${own.length ? 'Every third-party photograph' : 'Every photograph'} in this folder comes from [Wikimedia Commons](https://commons.wikimedia.org/) and is used under the licence shown below`,
  '(CC0, public domain, CC BY or CC BY-SA). Images were resized, cropped where needed, re-encoded for small files (very detailed',
  'scenes are slightly smoothed) and stripped of metadata.',
  'Where a licence requires attribution, the app shows the `attributionText` from `manifest.json` next to the image or on the detail page and links here.',
  '',
  `Generated by \`data/tools/build-photos.mjs\` on ${retrievedAt}. Do not edit by hand.`,
  '',
  section('Categories', credited.filter((m) => m.kind === 'category')),
  section('Representative photos by kind of place', credited.filter((m) => m.kind === 'type')),
  ...Object.entries(CITIES).map(([code, c]) => section(`${c.name} places`, credited.filter((m) => m.kind === 'place' && m.city === code))),
  ...(own.length ? [`## Generated files\n\nMade for this project with an image model; no third-party credit applies.\n\n${own.map((m) => `- \`${m.file}\`: ${m.subject}`).join('\n')}\n`] : []),
  // place-photos.mjs rewrites everything from this heading on.
  section('Exact places from Wikidata', credited.filter((m) => m.kind === 'place-osm')),
].join('\n');
fs.writeFileSync(path.join(OUT, 'ATTRIBUTION.md'), md);
const total = manifest.reduce((s, m) => s + fs.statSync(path.join(OUT, m.file)).size, 0);
console.log(`\n${manifest.length} images, ${(total / 1024 / 1024).toFixed(1)} MB`);
