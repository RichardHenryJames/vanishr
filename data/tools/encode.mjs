// JPEG encoding shared by build-photos.mjs and place-photos.mjs: at most 1600 px on the long edge, mozjpeg quality 72-78
// (never lower), metadata stripped, at most 450 KB (very detailed scenes are scaled down a little instead).
import crypto from 'node:crypto';
import sharp from 'sharp';

export const MAX_EDGE = 1600;
export const MIN_QUALITY = 72;
export const MAX_BYTES = 450 * 1024;
const QUALITIES = [78, 75, MIN_QUALITY];
const EDGES = [MAX_EDGE, 1440, 1280];

/** Downloads ask Commons for this width (a standard thumbnail step), so that the result stays sharp after resizing. */
export const SOURCE_WIDTH = 1920;

/** "crop": [left, top, width, height] as fractions of the source, e.g. to make a landscape picture from a portrait one. */
export async function cropped(input, crop) {
  if (!crop) return input;
  const upright = await sharp(input).rotate().toBuffer();
  const { width, height } = await sharp(upright).metadata();
  const [x, y, w, h] = crop;
  return sharp(upright).extract({ left: Math.round(x * width), top: Math.round(y * height), width: Math.round(w * width), height: Math.round(h * height) }).toBuffer();
}

/** Encodes one photo; with `ratio` (width / height) it is cut to that shape, else it keeps its own. Never enlarged. */
export async function encodePhoto(input, { ratio } = {}) {
  const upright = await sharp(input).rotate().toBuffer();
  const source = await sharp(upright).metadata();
  for (const edge of EDGES) {
    let resize = { width: edge, height: edge, fit: 'inside', withoutEnlargement: true };
    if (ratio) {
      const width = Math.round(Math.min(edge, source.width, source.height * ratio));
      resize = { width, height: Math.round(width / ratio), fit: 'cover' };
    }
    for (const quality of QUALITIES) {
      const data = await sharp(upright).resize(resize).jpeg({ quality, mozjpeg: true }).toBuffer();
      if (data.length <= MAX_BYTES) return { data, quality };
    }
  }
  throw new Error('photo does not fit the size limit');
}

/** The manifest fields that describe an encoded file. */
export async function describeFile(data) {
  const { width, height } = await sharp(data).metadata();
  const { dominant } = await sharp(data).stats();
  const dominantColor = '#' + [dominant.r, dominant.g, dominant.b].map((v) => v.toString(16).padStart(2, '0')).join('');
  return { width, height, dominantColor, sha256: crypto.createHash('sha256').update(data).digest('hex') };
}
