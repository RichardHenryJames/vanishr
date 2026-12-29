// Build data/photos from the reviewed selection: re-verify each file's licence on Commons, download the ~1600 px rendition,
// re-encode with sharp (EXIF stripped, <= 450 KB), then write manifest.json and ATTRIBUTION.md.
// Usage: node build-photos.mjs          (reads selection.json + slots.json; downloads are cached in cache/bin)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { TOOLS_DIR, DATA_DIR, getBinary, imageInfoForTitles, describePage, licenceAllowed } from './lib.mjs';
import { CITIES } from './cities.mjs';

const MAX_BYTES = 450 * 1024;
const OUT = path.join(DATA_DIR, 'photos');
const slots = JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, 'slots.json'), 'utf8'));
const selection = JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, 'selection.json'), 'utf8'));
const slotById = new Map(slots.map((s) => [s.id, s]));

for (const id of Object.keys(selection)) if (!slotById.has(id)) throw new Error(`selection.json has unknown slot ${id}`);

const titles = Object.values(selection).flat().map((p) => p.title);
const infos = new Map();
for (const page of await imageInfoForTitles(titles)) {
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
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(OUT, f));

const retrievedAt = new Date().toISOString().slice(0, 10);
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
    const raw = await getBinary(d.thumbUrl, 'bin');
    // Very detailed scenes (foliage) need a narrower rendition as well as lower quality; 1400 px is the floor verify-photos accepts.
    let quality, out;
    for (const width of [1600, 1500, 1400]) {
      for (quality = 84; quality >= 66; quality -= 4) {
        out = await sharp(raw).rotate().resize({ width, withoutEnlargement: true }).jpeg({ quality, mozjpeg: true }).toBuffer();
        if (out.length <= MAX_BYTES) break;
      }
      if (out.length <= MAX_BYTES) break;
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
      sha256: crypto.createHash('sha256').update(out).digest('hex'),
    });
    console.log(`${file} ${meta.width}x${meta.height} ${(out.length / 1024).toFixed(0)} KB q${quality} ${d.license} | ${author}`);
  }
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

const section = (title, rows) =>
  rows.length ? `## ${title}\n\n| File | Subject | Photographer | Licence | Source |\n|---|---|---|---|---|\n${rows.map((m) => `| \`${m.file}\` | ${m.subject} | ${m.author.replace(/\|/g, '/')} | [${m.license}](${m.licenseUrl}) | [Wikimedia Commons](${m.sourceUrl.replace(/ /g, '%20')}) |`).join('\n')}\n` : '';
const md = [
  '# Photo credits',
  '',
  'Every photograph in this folder comes from [Wikimedia Commons](https://commons.wikimedia.org/) and is used under the licence shown below',
  '(CC0, public domain, CC BY or CC BY-SA). Images were resized and re-encoded (metadata removed); they are otherwise unmodified.',
  'Where a licence requires attribution, the app shows the `attributionText` from `manifest.json` next to the image or on the detail page and links here.',
  '',
  `Generated by \`data/tools/build-photos.mjs\` on ${retrievedAt}. Do not edit by hand.`,
  '',
  section('Categories', manifest.filter((m) => m.kind === 'category')),
  ...Object.entries(CITIES).map(([code, c]) => section(`${c.name} places`, manifest.filter((m) => m.city === code))),
].join('\n');
fs.writeFileSync(path.join(OUT, 'ATTRIBUTION.md'), md);
const total = manifest.reduce((s, m) => s + fs.statSync(path.join(OUT, m.file)).size, 0);
console.log(`\n${manifest.length} images, ${(total / 1024 / 1024).toFixed(1)} MB`);
