// Text to outlines with the real Manrope (variable). Every exported SVG therefore renders identically without any installed font.
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as fontkit from 'fontkit';

export const BRAND_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FONT_PATH = join(BRAND_DIR, 'fonts', 'Manrope-Variable.ttf');

const base = fontkit.openSync(FONT_PATH);
const instances = new Map();

function instance(weight) {
  if (!instances.has(weight)) instances.set(weight, base.getVariation({ wght: weight }));
  return instances.get(weight);
}

const n = (v) => {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
};

/**
 * Outline a single line of text.
 * @returns {{ d: string, width: number, capHeight: number, xHeight: number, ascent: number, descent: number }}
 *   all lengths in the same unit as `size`; the path baseline sits at y, the left edge of the first glyph advance at x.
 */
export function outline(text, { weight = 800, size = 100, x = 0, y = 0, tracking = 0 } = {}) {
  const f = instance(weight);
  const scale = size / f.unitsPerEm;
  const run = f.layout(text);
  let pen = 0;
  let d = '';
  let left = 0;
  let right = 0;
  run.glyphs.forEach((glyph, i) => {
    const px = x + pen * scale;
    if (i === 0) left = px + glyph.bbox.minX * scale;
    right = px + glyph.bbox.maxX * scale;
    for (const c of glyph.path.commands) {
      const a = c.args;
      const X = (v) => n(px + v * scale);
      const Y = (v) => n(y - v * scale);
      if (c.command === 'moveTo') d += `M${X(a[0])} ${Y(a[1])}`;
      else if (c.command === 'lineTo') d += `L${X(a[0])} ${Y(a[1])}`;
      else if (c.command === 'quadraticCurveTo') d += `Q${X(a[0])} ${Y(a[1])} ${X(a[2])} ${Y(a[3])}`;
      else if (c.command === 'bezierCurveTo') d += `C${X(a[0])} ${Y(a[1])} ${X(a[2])} ${Y(a[3])} ${X(a[4])} ${Y(a[5])}`;
      else if (c.command === 'closePath') d += 'Z';
    }
    pen += run.positions[i].xAdvance + (i < run.glyphs.length - 1 ? (tracking * size) / scale : 0);
  });
  return {
    d,
    width: pen * scale,
    left,
    right,
    capHeight: f.capHeight * scale,
    xHeight: f.xHeight * scale,
    ascent: f.ascent * scale,
    descent: f.descent * scale,
  };
}

/** Width of a line without building the path (used to wrap taglines). */
export function measure(text, opts) {
  return outline(text, opts).width;
}

/** Greedy word wrap to a maximum width. */
export function wrap(text, maxWidth, opts) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, opts) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
