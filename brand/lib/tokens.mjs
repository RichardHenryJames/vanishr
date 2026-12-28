// Colour tokens: the single source is packages/shared/src/tokens.ts; brand/tokens.json mirrors it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BRAND_DIR } from './text.mjs';

export const SHARED_TOKENS = join(BRAND_DIR, '..', 'packages', 'shared', 'src', 'tokens.ts');

/** Import tokens.ts directly (Node strips the types). Only the colour objects are returned. */
export async function loadSharedColours() {
  const m = await import(pathToFileURL(SHARED_TOKENS).href);
  return { brand: { ...m.brand }, light: { ...m.light }, dark: { ...m.dark } };
}

export function loadBrandTokens() {
  const j = JSON.parse(readFileSync(join(BRAND_DIR, 'tokens.json'), 'utf8'));
  return { brand: j.brand, light: j.light, dark: j.dark };
}

/** @returns {string[]} human readable differences, empty when the files agree */
export function diffTokens(shared, local) {
  const problems = [];
  for (const group of ['brand', 'light', 'dark']) {
    const a = shared[group] ?? {};
    const b = local[group] ?? {};
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(key in b)) problems.push(`${group}.${key}: in tokens.ts (${a[key]}) but missing from brand/tokens.json`);
      else if (!(key in a)) problems.push(`${group}.${key}: in brand/tokens.json (${b[key]}) but not in tokens.ts`);
      else if (String(a[key]).toLowerCase() !== String(b[key]).toLowerCase()) problems.push(`${group}.${key}: tokens.ts ${a[key]} != brand/tokens.json ${b[key]}`);
    }
  }
  return problems;
}

/** WCAG 2.x relative luminance and contrast ratio for #RRGGBB colours. */
export function luminance(hex) {
  const v = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
