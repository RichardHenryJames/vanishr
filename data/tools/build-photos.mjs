// Build data/photos from the reviewed selection: re-verify each file's licence on Commons, download the 1920 px rendition,
// re-encode it (encode.mjs: at most 1600 px, quality 72+, metadata stripped), then write manifest.json and ATTRIBUTION.md.
// Category and type photos are cut to 3:2; landmark ("place") photos keep their shape.
// Usage: node build-photos.mjs          (reads selection.json + slots.json + slots-types.json; downloads are cached in cache/bin)
// Unchanged entries already encoded at quality 72+ are left untouched, as are place-osm entries (place-photos.mjs) and entries
// added by hand: "ai" (add-generated.mjs) and "flickr" (add-flickr.mjs).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { TOOLS_DIR, DATA_DIR, getBinary, imageInfoForTitles, describePage, licenceAllowed } from './lib.mjs';
import { MAX_BYTES, MIN_QUALITY, SOURCE_WIDTH, cropped, encodePhoto, describeFile } from './encode.mjs';
import { CITIES } from './cities.mjs';

const OUT = path.join(DATA_DIR, 'photos');
const slots = ['slots.json', 'slots-types.json'].flatMap((f) => JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, f), 'utf8')));
const selection = JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, 'selection.json'), 'utf8'));
const slotById = new Map(slots.map((s) => [s.id, s]));
const manifestFile = path.join(OUT, 'manifest.json');
const previous = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : [];
const unchanged = new Map(previous.map((m) => [m.file, m]));
const generated = new Map(previous.filter((m) => m.ai || m.flickr).map((m) => [m.file, m]));

for (const id of Object.keys(selection)) if (!slotById.has(id)) throw new Error(`selection.json has unknown slot ${id}`);

const titles = Object.values(selection).flat().map((p) => p.title);
const infos = new Map();
for (const page of await imageInfoForTitles(titles, SOURCE_WIDTH)) {
  const d = describePage(page);
  if (d) infos.set(page.title, d);
}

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
const authorOf = (pick, d) => pick.author || cleanAuthor(d.artist) || cleanAuthor(d.credit);

// Check every pick before touching data/photos, so a file whose licence changed on Commons cannot leave a half-built folder.
const rejected = Object.values(selection).flat().flatMap((pick) => {
  const t = pick.title;
  const d = infos.get(t);
  if (!d) return [`${t}: no Commons record`];
  if (!licenceAllowed(d.license)) return [`${t}: licence "${d.license}" not allowed`];
  if (!authorOf(pick, d)) return [`${t}: no author`];
  return d.nonFree === 'true' ? [`${t}: flagged non-free`] : [];
});
if (rejected.length) throw new Error(`Fix selection.json first:\n${rejected.join('\n')}`);

fs.mkdirSync(OUT, { recursive: true });

const retrievedAt = new Date().toISOString().slice(0, 10);
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const manifest = [];
for (const slot of slots) {
  const picks = selection[slot.id];
  if (!picks?.length) continue;
  let n = 0;
  for (const pick of picks) {
    const d = infos.get(pick.title);
    const author = authorOf(pick, d);
    n += 1;
    const file = `${slot.id}-${String(n).padStart(2, '0')}.jpg`;
    if (generated.has(file)) continue;
    const shared = slot.kind !== 'place';
    const kept = unchanged.get(file);
    // The hash check also redoes files that a run which stopped half-way rewrote without saving the manifest.
    const current = kept && fs.existsSync(path.join(OUT, file)) ? fs.readFileSync(path.join(OUT, file)) : null;
    if (current && kept.sourceUrl === d.pageUrl && kept.alt === pick.alt && String(kept.crop ?? '') === String(pick.crop ?? '') && sha256(current) === kept.sha256 && current.length <= MAX_BYTES && kept.quality >= MIN_QUALITY) {
      manifest.push(kept);
      continue;
    }
    const raw = await cropped(await getBinary(d.thumbUrl, 'bin'), pick.crop);
    const { data, quality } = await encodePhoto(raw, shared ? { ratio: 1.5 } : {});
    fs.writeFileSync(path.join(OUT, file), data);
    const { width, height, dominantColor, sha256: hash } = await describeFile(data);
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
      width,
      height,
      dominantColor,
      sourceUrl: d.pageUrl,
      author,
      license: d.license,
      // Commons gives no licence URL for public-domain files; link the file page, which states why it is in the public domain.
      licenseUrl: d.licenseUrl || (d.license === 'Public domain' ? d.pageUrl : ''),
      attributionText: `Photo: ${author} / ${d.license} / Wikimedia Commons`,
      retrievedAt,
      sha256: hash,
      quality,
      ...(pick.crop ? { crop: pick.crop } : {}),
    });
    console.log(`${file} ${width}x${height} ${(data.length / 1024).toFixed(0)} KB q${quality} ${d.license} | ${author}`);
  }
}
// Photos of exact OpenStreetMap places are added by place-photos.mjs; "ai" and "flickr" entries by their own tools. Keep them.
manifest.push(...previous.filter((m) => (m.kind === 'place-osm' || m.ai || m.flickr) && fs.existsSync(path.join(OUT, m.file))));
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.jpg') && !manifest.some((m) => m.file === f)) fs.unlinkSync(path.join(OUT, f));
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');

const section = (title, rows) =>
  rows.length ? `## ${title}\n\n| File | Subject | Photographer | Licence | Source |\n|---|---|---|---|---|\n${rows.map((m) => `| \`${m.file}\` | ${m.subject} | ${m.author.replace(/\|/g, '/')} | [${m.license}](${m.licenseUrl}) | [${m.flickr ? 'Flickr' : 'Wikimedia Commons'}](${m.sourceUrl.replace(/ /g, '%20')}) |`).join('\n')}\n` : '';
const own = manifest.filter((m) => m.ai);
const credited = manifest.filter((m) => !m.ai);
const md = [
  '# Photo credits',
  '',
  `${own.length ? 'Every third-party photograph' : 'Every photograph'} in this folder comes from [Wikimedia Commons](https://commons.wikimedia.org/) or [Flickr](https://www.flickr.com/) and is used under the licence shown below`,
  '(CC0, public domain, CC BY or CC BY-SA). Images were resized to at most 1600 px, cropped where needed, re-encoded as JPEG (quality 72 or higher)',
  'and stripped of metadata.',
  'The app lists every author, licence and source on its credits page; screens show no credit next to a picture (docs/irl/CONTENT.md 3.3).',
  '',
  `Generated by \`data/tools/build-photos.mjs\` on ${retrievedAt}. Do not edit by hand.`,
  '',
  section('Categories', credited.filter((m) => m.kind === 'category')),
  section('Representative photos by kind of place', credited.filter((m) => m.kind === 'type')),
  ...Object.entries(CITIES).map(([code, c]) => section(`${c.name} places`, credited.filter((m) => m.kind === 'place' && m.city === code))),
  ...(own.length ? [`## Generated files\n\nMade for this project with an image model; no third-party credit applies.\n\n${own.map((m) => `- \`${m.file}\`: ${m.subject}`).join('\n')}\n`] : []),
  // place-photos.mjs rewrites everything from this heading on.
  section('Exact places (OpenStreetMap)', credited.filter((m) => m.kind === 'place-osm')),
].join('\n');
fs.writeFileSync(path.join(OUT, 'ATTRIBUTION.md'), md);
const total = manifest.reduce((s, m) => s + fs.statSync(path.join(OUT, m.file)).size, 0);
console.log(`\n${manifest.length} images, ${(total / 1024 / 1024).toFixed(1)} MB`);
