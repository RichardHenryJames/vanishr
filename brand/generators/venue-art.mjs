// Venue art kit: a designed 4:3 card per venue type (gradient from the category colour, orbit rings with the lime spark, a large geometric glyph,
// a subtle pattern, a calm bottom area for white text), in a light and a dark variant. Used where a place has no photo.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND_DIR } from '../lib/text.mjs';
import { emit } from '../lib/emit.mjs';
import { C, r } from '../lib/brand.mjs';
import { mix } from '../lib/colour.mjs';
import { contrast } from '../lib/tokens.mjs';

export const CARD = { width: 800, height: 600, centreX: 400, centreY: 212, glyph: 260, ring: 160, textZoneTop: 372 };
const SPEC = JSON.parse(readFileSync(join(BRAND_DIR, 'src', 'venue-art.json'), 'utf8'));
const SPRITE = readFileSync(join(BRAND_DIR, 'src', 'venue-icons.svg'), 'utf8');
const GLYPHS = Object.fromEntries([...SPRITE.matchAll(/<symbol id="([^"]+)"[^>]*>([\s\S]*?)<\/symbol>/g)].map((m) => [m[1], m[2].replace(/\n\s*/g, '').trim()]));

const DIRS = [[0.1, 0, 0.9, 1], [0.9, 0, 0.1, 1], [0.5, 0, 0.5, 1], [0, 0.15, 1, 0.85]];
const ACCENTS = { lime: C.lime, ivory: C.ivory };
const SUNKEN_DARK = '#12141F';

// Pattern tiles (white, drawn at very low opacity). Each returns { defs, fill } or null when the pattern is drawn explicitly.
const tiles = {
  dots: () => `<pattern id="pt" width="30" height="30" patternUnits="userSpaceOnUse"><circle cx="15" cy="15" r="2.4" fill="#fff"/></pattern>`,
  plus: () => `<pattern id="pt" width="44" height="44" patternUnits="userSpaceOnUse"><path d="M22 16v12M16 22h12" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></pattern>`,
  grid: () => `<pattern id="pt" width="44" height="44" patternUnits="userSpaceOnUse"><path d="M44 0H0v44" fill="none" stroke="#fff" stroke-width="1.6"/></pattern>`,
  lines: () => `<pattern id="pt" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M-6 6l12-12M0 26L26 0M20 32l12-12" stroke="#fff" stroke-width="2.2"/></pattern>`,
  chevrons: () => `<pattern id="pt" width="48" height="32" patternUnits="userSpaceOnUse"><path d="M0 22l24-14 24 14" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></pattern>`,
  scallops: () => `<pattern id="pt" width="48" height="24" patternUnits="userSpaceOnUse"><path d="M-24 24a24 24 0 0 1 48 0M24 24a24 24 0 0 1 48 0" fill="none" stroke="#fff" stroke-width="2.2"/></pattern>`,
  waves: () => `<pattern id="pt" width="56" height="22" patternUnits="userSpaceOnUse"><path d="M0 11q14-12 28 0t28 0" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></pattern>`,
  stripes: () => `<pattern id="pt" width="28" height="28" patternUnits="userSpaceOnUse"><rect width="12" height="28" fill="#fff"/></pattern>`,
  squares: () => `<pattern id="pt" width="36" height="36" patternUnits="userSpaceOnUse"><rect x="12" y="12" width="12" height="12" rx="3" fill="#fff"/></pattern>`,
  confetti: () => `<pattern id="pt" width="96" height="96" patternUnits="userSpaceOnUse"><rect x="10" y="14" width="14" height="5" rx="2.5" fill="#fff" transform="rotate(28 17 16)"/><circle cx="62" cy="20" r="4" fill="#fff"/><rect x="40" y="58" width="14" height="5" rx="2.5" fill="#fff" transform="rotate(-34 47 60)"/><circle cx="14" cy="70" r="3.5" fill="#fff"/><rect x="72" y="64" width="12" height="5" rx="2.5" fill="#fff" transform="rotate(70 78 66)"/></pattern>`,
  rays: null,
};

function patternMarkup(name, opacity) {
  if (name === 'rays') {
    let d = '';
    for (let a = 0; a < 360; a += 12) {
      const rad = (a * Math.PI) / 180;
      d += `M${r(CARD.centreX + Math.cos(rad) * 190)} ${r(CARD.centreY + Math.sin(rad) * 190)}L${r(CARD.centreX + Math.cos(rad) * 560)} ${r(CARD.centreY + Math.sin(rad) * 560)}`;
    }
    return { defs: '', body: `<path d="${d}" stroke="#fff" stroke-width="3" stroke-opacity="${opacity}" fill="none"/>` };
  }
  return { defs: tiles[name](), body: `<rect width="${CARD.width}" height="${CARD.height}" fill="url(#pt)" fill-opacity="${opacity}"/>` };
}

function palette(t, variant) {
  if (variant === 'light') return { from: t.from, to: t.to, glyph: '#FFFFFF', ring: '#FFFFFF', pattern: 0.075, shadeColour: mix(t.to, '#000000', 0.25), shadeAlpha: 0.55 };
  return {
    from: mix(t.from, C.midnight, 0.6),
    to: mix(t.to, SUNKEN_DARK, 0.45),
    glyph: mix(t.from, '#FFFFFF', 0.78),
    ring: mix(t.from, '#FFFFFF', 0.7),
    pattern: 0.05,
    shadeColour: SUNKEN_DARK,
    shadeAlpha: 0.5,
  };
}

/** Colour under the white caption zone (lower left, after the bottom shade) and its contrast with white. */
function captionContrast(p, dir) {
  const [x1, y1, x2, y2] = dir;
  const px = 0.12;
  const py = 0.9;
  const t = Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2)));
  const under = mix(p.from, p.to, t);
  const shade = p.shadeAlpha * Math.max(0, (py - 0.55) / 0.45);
  const colour = mix(under, p.shadeColour, shade);
  return { colour, ratio: contrast('#FFFFFF', colour) };
}

export function cardSvg(t, variant) {
  const dir = DIRS[t.dir % DIRS.length];
  const p = palette(t, variant);
  const accent = ACCENTS[t.accent] ?? C.lime;
  const { width: W, height: H, centreX: cx, centreY: cy } = CARD;
  const k = CARD.glyph / 96;
  const glyph = GLYPHS[t.id].replaceAll('#FFFFFF', p.glyph);
  const pat = patternMarkup(t.pattern, p.pattern);

  // ring with a notch where the spark bites, exactly like the logo (spark at -40 degrees)
  const R = CARD.ring;
  const sparkR = 18;
  const half = 2 * Math.asin((sparkR + 10) / (2 * R));
  const a0 = (-40 * Math.PI) / 180;
  const pt = (a) => `${r(cx + R * Math.cos(a))} ${r(cy + R * Math.sin(a))}`;
  const ring = `<path d="M${pt(a0 + half)}A${R} ${R} 0 1 1 ${pt(a0 - half)}" fill="none" stroke="${p.ring}" stroke-opacity=".55" stroke-width="4" stroke-linecap="round"/>`;
  const spark = `<circle cx="${r(cx + R * Math.cos(a0))}" cy="${r(cy + R * Math.sin(a0))}" r="${sparkR}" fill="${accent}"/>`;
  const echoes = [R + 78, R + 160, R + 250]
    .map((rr, i) => `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="none" stroke="#fff" stroke-opacity="${[0.09, 0.06, 0.04][i]}" stroke-width="2"/>`)
    .join('');

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t.label}">` +
    `<defs>` +
    `<linearGradient id="bg" x1="${dir[0]}" y1="${dir[1]}" x2="${dir[2]}" y2="${dir[3]}"><stop offset="0" stop-color="${p.from}"/><stop offset="1" stop-color="${p.to}"/></linearGradient>` +
    `<radialGradient id="glow" cx="${cx}" cy="${cy}" r="250" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="${p.shadeColour}" stop-opacity="0"/><stop offset="1" stop-color="${p.shadeColour}" stop-opacity="${p.shadeAlpha}"/></linearGradient>` +
    pat.defs +
    `</defs>` +
    `<rect width="${W}" height="${H}" fill="url(#bg)"/>` +
    pat.body +
    `<rect width="${W}" height="${H}" fill="url(#glow)"/>` +
    echoes + ring + spark +
    `<g transform="translate(${r(cx - CARD.glyph / 2)} ${r(cy - CARD.glyph / 2)}) scale(${r(k, 4)})">${glyph}</g>` +
    `<rect width="${W}" height="${H}" fill="url(#shade)"/>` +
    `</svg>\n`;
  return { svg, palette: p, dir };
}

export function buildVenueArt() {
  const out = { version: 1, aspect: '4:3', width: CARD.width, height: CARD.height, viewBox: `0 0 ${CARD.width} ${CARD.height}`, textZone: { top: CARD.textZoneTop, bottom: CARD.height, note: 'Keep captions in this band; white text is contrast-checked against the colour under it.' }, order: [], types: {} };
  for (const t of SPEC.types) {
    const category = t.category ? SPEC.categories[t.category] : null;
    const label = t.id.replace(/_/g, ' ');
    const entry = { id: t.id, category: t.category, categoryColour: category, icon: t.icon, glyph: t.id, pattern: t.pattern, accent: ACCENTS[t.accent] };
    for (const variant of ['light', 'dark']) {
      const suffix = variant === 'dark' ? '-dark' : '';
      const { svg, palette: p, dir } = cardSvg({ ...t, label }, variant);
      const cc = captionContrast(p, DIRS[t.dir % DIRS.length]);
      if (cc.ratio < 4.5) throw new Error(`venue art ${t.id} ${variant}: white caption contrast ${cc.ratio.toFixed(2)} is below 4.5, darken "to" in src/venue-art.json`);
      emit(`venue-art/${t.id}${suffix}.svg`, svg, `Venue art card, 4:3, ${variant} variant, for a ${label} with no photo.`);
      entry[variant] = { from: p.from, to: p.to, glyph: p.glyph, captionUnder: cc.colour, captionContrast: Math.round(cc.ratio * 100) / 100, svg: `venue-art/${t.id}${suffix}.svg` };
    }
    out.order.push(t.id);
    out.types[t.id] = entry;
  }
  emit('venue-art/venue-art.json', JSON.stringify(out, null, 2) + '\n', 'Venue art index: per venue type the category, V1004 icon name, gradient and glyph colours (light and dark), caption contrast and file names.');
  return out;
}

export default buildVenueArt;
