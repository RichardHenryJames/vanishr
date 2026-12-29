// Contact sheets of the finished photos in data/photos, labelled with file names, for the final visual review.
// Usage: node review-photos.mjs [--per=20] [filePrefix ...]     Output: cache/sheets/final-<n>.jpg (manifest order)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { CACHE_DIR, DATA_DIR } from './lib.mjs';

const args = process.argv.slice(2);
const per = Number(args.find((a) => a.startsWith('--per='))?.split('=')[1] ?? 20);
const prefixes = args.filter((a) => !a.startsWith('--'));
const PHOTOS = path.join(DATA_DIR, 'photos');
const files = JSON.parse(fs.readFileSync(path.join(PHOTOS, 'manifest.json'), 'utf8'))
  .map((m) => m.file)
  .filter((f) => !prefixes.length || prefixes.some((p) => f.startsWith(p)));

const W = 400, H = 270, GAP = 4, COLS = 4;
const label = (t) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="28"><rect width="${W}" height="28" fill="#000" fill-opacity="0.75"/><text x="8" y="20" font-family="Verdana, Arial, sans-serif" font-size="17" font-weight="bold" fill="#fff">${t}</text></svg>`,
  );

fs.mkdirSync(path.join(CACHE_DIR, 'sheets'), { recursive: true });
for (let s = 0; s * per < files.length; s++) {
  const part = files.slice(s * per, (s + 1) * per);
  const composites = [];
  for (let k = 0; k < part.length; k++) {
    const left = (k % COLS) * (W + GAP), top = Math.floor(k / COLS) * (H + GAP);
    composites.push({ input: await sharp(path.join(PHOTOS, part[k])).resize(W, H, { fit: 'cover' }).toBuffer(), left, top });
    composites.push({ input: label(part[k]), left, top: top + H - 28 });
  }
  const out = path.join(CACHE_DIR, 'sheets', `final-${s + 1}.jpg`);
  await sharp({ create: { width: COLS * (W + GAP), height: Math.ceil(part.length / COLS) * (H + GAP), channels: 3, background: '#222' } })
    .composite(composites)
    .jpeg({ quality: 78 })
    .toFile(out);
  console.log(out);
}
