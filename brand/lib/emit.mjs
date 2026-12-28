// Writes files into brand/dist and records every one in dist/manifest.json (path, bytes, size, use), which verify.mjs and the BRAND.md file table are generated from.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { BRAND_DIR } from './text.mjs';
import { pngInfo, readIco } from './png.mjs';

export const DIST = join(BRAND_DIR, 'dist');
const entries = [];

export function resetDist() {
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });
  entries.length = 0;
}

function svgSize(text) {
  const w = /<svg[^>]*\swidth="([\d.]+)"/.exec(text);
  const h = /<svg[^>]*\sheight="([\d.]+)"/.exec(text);
  if (w && h) return { width: Number(w[1]), height: Number(h[1]) };
  const vb = /viewBox="([\d.\s-]+)"/.exec(text);
  if (vb) {
    const p = vb[1].trim().split(/\s+/).map(Number);
    return { width: p[2], height: p[3] };
  }
  return { width: 0, height: 0 };
}

/**
 * @param {string} rel path under dist, forward slashes
 * @param {Buffer|string} data
 * @param {string} use one line, who uses this file and for what
 * @param {{ group?: string, opaque?: boolean }} [meta]
 */
export function emit(rel, data, use, meta = {}) {
  const abs = join(DIST, rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, data);
  const bytes = Buffer.byteLength(data);
  const ext = rel.split('.').pop();
  const entry = { path: rel, bytes, format: ext, use, group: meta.group ?? rel.split('/')[0] };
  if (ext === 'png') {
    const i = pngInfo(Buffer.from(data));
    Object.assign(entry, { width: i.width, height: i.height, alpha: i.colorType === 6 });
  } else if (ext === 'svg') Object.assign(entry, svgSize(String(data)));
  else if (ext === 'ico') entry.sizes = readIco(Buffer.from(data)).map((e) => e.width);
  entries.push(entry);
  return entry;
}

export function writeManifest() {
  const sorted = [...entries].sort((a, b) => a.path.localeCompare(b.path));
  writeFileSync(join(DIST, 'manifest.json'), JSON.stringify({ generatedBy: 'brand/build.mjs', count: sorted.length, files: sorted }, null, 2) + '\n');
  return sorted;
}

export const manifestEntries = () => entries;
