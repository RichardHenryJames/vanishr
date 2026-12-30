// Shared brand building blocks: colours, the symbol from src/symbol.svg, wordmark lock-ups, and SVG helpers.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND_DIR, outline } from './text.mjs';
import { loadBrandTokens } from './tokens.mjs';

export const tokens = loadBrandTokens();
export const C = tokens.brand; // midnight, ivory, lime, violet, darkSurface, gray

export const TAGLINE = 'Find your people. Discover your city. Make real plans.';
export const NAME = 'IRL Around';

const symbolSource = readFileSync(join(BRAND_DIR, 'src', 'symbol.svg'), 'utf8');
if (!symbolSource.includes('#B8F36B') || C.lime.toUpperCase() !== '#B8F36B') throw new Error('symbol.svg lime must equal the lime token');
const stripSymbol = (source) =>
  source
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s+id="[^"]*"/g, '')
    .replace(/\n\s*/g, '')
    .trim();
const symbolInner = stripSymbol(symbolSource);
const smallSymbolInner = stripSymbol(readFileSync(join(BRAND_DIR, 'src', 'symbol-small.svg'), 'utf8'));

/** The symbol lives in a 120 unit square; the drawn artwork (the pin) is 99 units tall, from 10.5 to 109.5, and centred. */
export const SYMBOL_BOX = 120;
export const SYMBOL_INK = { min: 10.5, size: 99 };
/** Distance of the farthest symbol point from the centre (the tip and the crown of the pin): used to fit the symbol in circular safe zones. */
export const SYMBOL_RADIUS = 50;

/**
 * Symbol markup in its own 120 unit coordinate space. `ink` colours the pin, `spark` and `spark2` the two friends
 * (`none` leaves them cut out of the pin, for one-colour versions).
 */
export function symbolInnerMarkup({ ink, spark = '#FFFFFF', spark2 = spark, small = false }) {
  // One pass, so a colour that equals a placeholder (a lime pin) is never replaced a second time.
  const colours = { currentColor: ink, '#B8F36B': spark, '#8D75FF': spark2 };
  return (small ? smallSymbolInner : symbolInner).replace(/currentColor|#B8F36B|#8D75FF/g, (key) => colours[key]);
}

/** Place the symbol so its drawn artwork is `size` tall with the top left corner of its square at (x, y). */
export function symbolAt(x, y, size, colours) {
  const k = size / SYMBOL_INK.size;
  return `<g transform="translate(${r(x - SYMBOL_INK.min * k)} ${r(y - SYMBOL_INK.min * k)}) scale(${r(k, 5)})">${symbolInnerMarkup(colours)}</g>`;
}

/**
 * Place the symbol centred on (cx, cy) with its artwork `diameter` tall.
 * `colours.small` selects the 16 to 48 px optical cut (100 units tall instead of 99, so it is scaled to match).
 */
export function symbolCentred(cx, cy, diameter, colours) {
  const k = diameter / (colours.small ? 100 : SYMBOL_INK.size);
  return `<g transform="translate(${r(cx - 60 * k)} ${r(cy - 60 * k)}) scale(${r(k, 5)})">${symbolInnerMarkup(colours)}</g>`;
}

export function r(v, digits = 2) {
  const p = 10 ** digits;
  const out = Math.round(v * p) / p;
  return Object.is(out, -0) ? 0 : out;
}

export const svgDoc = (w, h, body, { viewBox, title, desc } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${r(w)}" height="${r(h)}" viewBox="${viewBox ?? `0 0 ${r(w)} ${r(h)}`}" role="img"${title ? ` aria-label="${title}"` : ''}>${title ? `<title>${title}</title>` : ''}${desc ? `<desc>${desc}</desc>` : ''}${body}</svg>\n`;

/**
 * Wordmark lock-ups. All geometry is expressed from one unit: the symbol height H (the drawn ring diameter).
 * Colours: { ink, spark } for the symbol; `text` for the wordmark (defaults to ink).
 */
export const WORDMARK = { irlWeight: 800, aroundWeight: 500, tracking: -0.02, sizeRatio: 0.6, gapRatio: 0.3, wordGapRatio: 0.26 };

export function wordmarkPaths(size, { x = 0, baseline = 0, text = 'IRL Around' } = {}) {
  const { irlWeight, aroundWeight, tracking, wordGapRatio } = WORDMARK;
  if (text === 'IRL') {
    const a = outline('IRL', { weight: irlWeight, size, x, y: baseline, tracking });
    return { d: [a.d], left: a.left, right: a.right, capHeight: a.capHeight, width: a.right - a.left };
  }
  const a = outline('IRL', { weight: irlWeight, size, x, y: baseline, tracking });
  const b = outline('Around', { weight: aroundWeight, size, x: x + a.width + size * wordGapRatio, y: baseline, tracking });
  return { d: [a.d, b.d], left: a.left, right: b.right, capHeight: a.capHeight, width: b.right - a.left };
}

/** Horizontal lock-up: symbol left, wordmark right, vertically centred on the cap height. Tight bounds, no clear space. */
export function horizontalLockup(H, colours, { wordmark = 'IRL Around' } = {}) {
  const { sizeRatio, gapRatio } = WORDMARK;
  const size = H * sizeRatio;
  const probe = wordmarkPaths(size, { text: wordmark });
  const textX = H + H * gapRatio - probe.left;
  const baseline = H / 2 + probe.capHeight / 2;
  const wm = wordmarkPaths(size, { x: textX, baseline, text: wordmark });
  const width = wm.right;
  const text = colours.text ?? colours.ink;
  const body = symbolAt(0, 0, H, colours) + wm.d.map((d) => `<path fill="${text}" d="${d}"/>`).join('');
  return { width, height: H, body };
}

/** Stacked lock-up: symbol on top, one line wordmark centred below. */
export function stackedLockup(H, colours) {
  const size = H * 0.3;
  const probe = wordmarkPaths(size);
  const gap = H * 0.2;
  const baseline = H + gap + probe.capHeight;
  const width = Math.max(H, probe.width);
  const wm = wordmarkPaths(size, { x: (width - probe.width) / 2 - probe.left, baseline });
  const text = colours.text ?? colours.ink;
  const body = symbolAt((width - H) / 2, 0, H, colours) + wm.d.map((d) => `<path fill="${text}" d="${d}"/>`).join('');
  return { width, height: baseline, body };
}

/** The word "IRL" alone. */
export function compactWordmark(size, colours) {
  const wm = wordmarkPaths(size, { text: 'IRL' });
  const x = -wm.left;
  const baseline = wm.capHeight;
  const p = wordmarkPaths(size, { x, baseline, text: 'IRL' });
  const text = colours.text ?? colours.ink;
  return { width: p.width, height: wm.capHeight, body: p.d.map((d) => `<path fill="${text}" d="${d}"/>`).join('') };
}

/** Colour sets: ink for the pin, spark and spark2 for the two friends (`none` cuts them out), text for the wordmark. */
export const SCHEMES = {
  light: { ink: C.midnight, spark: C.lime, spark2: C.violet, text: C.midnight },  // on ivory or white
  dark: { ink: C.lime, spark: C.midnight, spark2: C.violet, text: C.ivory },      // on midnight
  'mono-midnight': { ink: C.midnight, spark: 'none', text: C.midnight },
  'mono-white': { ink: '#FFFFFF', spark: 'none', text: '#FFFFFF' },
};

/** On the lime field of the app icon: a midnight pin with a lime and a violet friend. */
export const ICON_COLOURS = { ink: C.midnight, spark: C.lime, spark2: C.violet };
