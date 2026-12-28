// Typographic helpers for compositions: outlined text lines with the real Manrope, and the faint "orbit echo" rings used behind hero art.
import { outline } from './text.mjs';
import { r } from './brand.mjs';

const TRACKING = -0.025;

/**
 * Lay out lines of outlined text. `y` is the baseline of the FIRST line, or of the LAST line when `fromBottom` is true.
 * @returns {{ body: string, widths: number[], baselines: number[], capHeight: number }}
 */
export function textLines(lines, { x, y, size, weight = 800, lineHeight = 1.12, tracking = TRACKING, fill, anchor = 'start', fromBottom = false }) {
  const step = size * lineHeight;
  const first = fromBottom ? y - step * (lines.length - 1) : y;
  const widths = [];
  const baselines = [];
  let body = '';
  let cap = 0;
  lines.forEach((line, i) => {
    const baseline = first + i * step;
    const probe = outline(line, { weight, size, tracking });
    const w = probe.right - probe.left;
    const left = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    const o = outline(line, { weight, size, tracking, x: left - probe.left, y: baseline });
    widths.push(w);
    baselines.push(baseline);
    cap = o.capHeight;
    body += `<path fill="${fill}" d="${o.d}"/>`;
  });
  return { body, widths, baselines, capHeight: cap };
}

/**
 * The tagline block. The last words are emphasised: lime marker behind midnight type on light backgrounds, lime type on dark ones.
 * `colours`: { ink, marker, onMarker, onDark }.
 */
export function headline(lines, { x, y, size, scheme, emphasis = 'real plans.', anchor = 'start', fromBottom = true, lineHeight = 1.12, weight = 800, colours }) {
  const all = textLines(lines, { x, y, size, weight, lineHeight, fill: colours.ink, anchor, fromBottom });
  const last = lines.length - 1;
  const text = lines[last];
  const at = text.indexOf(emphasis);
  if (at < 0) return all.body;

  let body = textLines(lines.slice(0, last), { x, y: all.baselines[0], size, weight, lineHeight, fill: colours.ink, anchor }).body;
  const baseline = all.baselines[last];
  const full = outline(text, { weight, size, tracking: TRACKING });
  const width = full.right - full.left;
  const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
  const originX = left - full.left;
  const lead = text.slice(0, at);
  if (lead) {
    const lw = outline(lead, { weight, size, tracking: TRACKING }).width + size * TRACKING;
    body += `<path fill="${colours.ink}" d="${outline(lead.trimEnd(), { weight, size, tracking: TRACKING, x: originX, y: baseline }).d}"/>`;
    return body + emphasise(emphasis, originX + lw, baseline, size, weight, scheme, colours);
  }
  return body + emphasise(emphasis, originX, baseline, size, weight, scheme, colours);
}

function emphasise(text, x, baseline, size, weight, scheme, colours) {
  const o = outline(text, { weight, size, tracking: TRACKING, x, y: baseline });
  if (scheme === 'light') {
    const padX = size * 0.14;
    return (
      `<rect x="${r(o.left - padX)}" y="${r(baseline - size * 0.8)}" width="${r(o.right - o.left + padX * 2)}" height="${r(size * 1.02)}" rx="${r(size * 0.22)}" fill="${colours.marker}"/>` +
      `<path fill="${colours.onMarker}" d="${o.d}"/>`
    );
  }
  return `<path fill="${colours.onDark}" d="${o.d}"/>`;
}

/** Faint concentric rings around the symbol, echoing "around you". Purely decorative. */
export function orbitEchoes(cx, cy, diameter, colour, { opacity = 0.14, strokeWidth = 2, scales = [1.36, 1.78, 2.3] } = {}) {
  return scales
    .map((k, i) => `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r((diameter * k) / 2)}" fill="none" stroke="${colour}" stroke-opacity="${r(opacity / (1 + i * 0.7), 3)}" stroke-width="${strokeWidth}"/>`)
    .join('');
}
