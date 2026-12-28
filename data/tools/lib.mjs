// Shared helpers for the content tools: polite, cached access to Wikimedia Commons and OpenStreetMap Nominatim.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(TOOLS_DIR, '..');
export const CACHE_DIR = path.join(TOOLS_DIR, 'cache');
export const USER_AGENT = 'IRLAround-contentprep/1.0 (repo owner contact via GitHub RichardHenryJames)';

const MIN_GAP_MS = 1100; // at most one request per second to each service
let lastRequestAt = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');

export function cachePath(kind, key, ext) {
  const dir = path.join(CACHE_DIR, kind);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${sha1(key)}.${ext}`);
}

async function politeFetch(url, attempt = 0) {
  const wait = lastRequestAt + MIN_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en' } });
  if ((res.status === 429 || res.status >= 500) && attempt < 4) {
    const retry = Number(res.headers.get('retry-after')) || 5 * (attempt + 1);
    await sleep(retry * 1000);
    return politeFetch(url, attempt + 1);
  }
  return res;
}

export async function getJson(url, kind = 'api') {
  const file = cachePath(kind, url, 'json');
  if (fs.existsSync(file)) {
    const cached = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!cached?.error) return cached;
  }
  for (let attempt = 0; ; attempt++) {
    const res = await politeFetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const json = await res.json();
    // The Commons search backend sometimes answers HTTP 200 with an error body ("search is too busy"); never cache that.
    if (json?.error) {
      if (attempt >= 2) throw new Error(`API error ${json.error.code} for ${url}`);
      await sleep(8000 * (attempt + 1));
      continue;
    }
    fs.writeFileSync(file, JSON.stringify(json));
    return json;
  }
}

export async function getBinary(url, kind = 'bin') {
  const file = cachePath(kind, url, 'bin');
  if (fs.existsSync(file)) return fs.readFileSync(file);
  const res = await politeFetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(file, buf);
  return buf;
}

export const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';

export function commonsUrl(params) {
  const u = new URL(COMMONS_API);
  for (const [k, v] of Object.entries({ format: 'json', formatversion: '2', ...params })) u.searchParams.set(k, String(v));
  return u.toString();
}

// Licences the product may reuse and redistribute commercially with attribution.
const ALLOWED = [/^CC0( 1\.0)?$/i, /^Public domain$/i, /^CC BY (2\.0|3\.0|4\.0)$/i, /^CC BY-SA (2\.0|3\.0|4\.0)$/i];
export function licenceAllowed(shortName) {
  return ALLOWED.some((re) => re.test((shortName || '').trim()));
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
export function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m])
    .replace(/\s+/g, ' ')
    .trim();
}

export function metaValue(ext, key) {
  const v = ext?.[key]?.value;
  return v === undefined || v === null ? '' : String(v);
}

// Fetch imageinfo (with licence metadata) for exact Commons file titles.
export async function imageInfoForTitles(titles, thumbWidth = 1600) {
  const out = [];
  for (let i = 0; i < titles.length; i += 20) {
    const chunk = titles.slice(i, i + 20);
    const url = commonsUrl({
      action: 'query',
      titles: chunk.join('|'),
      prop: 'imageinfo',
      iiprop: 'url|size|mime|extmetadata|timestamp',
      iiurlwidth: thumbWidth,
    });
    const json = await getJson(url);
    for (const page of json.query?.pages ?? []) out.push(page);
  }
  return out;
}

// The API appends ?utm_... tracking parameters to media URLs; drop them so URLs can be rewritten and cached.
export const cleanUrl = (u) => (u ? u.split('?')[0] : u);

// Community quality signals found in the file's categories (Featured / Quality / Valued images).
export function qualityScore(categories) {
  const c = categories || '';
  if (/featured pictures/i.test(c)) return 3;
  if (/quality images/i.test(c)) return 2;
  if (/valued images/i.test(c)) return 1;
  return 0;
}

export function describePage(page) {
  const ii = page.imageinfo?.[0];
  if (!ii) return null;
  const ext = ii.extmetadata ?? {};
  return {
    title: page.title,
    pageUrl: ii.descriptionurl,
    url: cleanUrl(ii.url),
    thumbUrl: cleanUrl(ii.thumburl),
    width: ii.width,
    height: ii.height,
    mime: ii.mime,
    license: metaValue(ext, 'LicenseShortName'),
    licenseUrl: metaValue(ext, 'LicenseUrl'),
    usageTerms: stripHtml(metaValue(ext, 'UsageTerms')),
    artist: stripHtml(metaValue(ext, 'Artist')),
    artistHtml: metaValue(ext, 'Artist'),
    credit: stripHtml(metaValue(ext, 'Credit')),
    attributionRequired: metaValue(ext, 'AttributionRequired'),
    copyrighted: metaValue(ext, 'Copyrighted'),
    nonFree: metaValue(ext, 'NonFree'),
    restrictions: metaValue(ext, 'Restrictions'),
    description: stripHtml(metaValue(ext, 'ImageDescription')),
    date: stripHtml(metaValue(ext, 'DateTimeOriginal')),
    categories: metaValue(ext, 'Categories'),
  };
}
