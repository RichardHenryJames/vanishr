// Collect photo candidates per slot from Wikimedia Commons and keep the ones whose licence is on the allow list.
// Usage: node search-commons.mjs [slotId ...]     (slots come from slots.json; every API response is cached in cache/api)
// Query kinds in slots.json:
//   "wp:Article title"   images used in that English Wikipedia article + its Wikidata main image + its Commons category (editor-chosen photos first)
//   "cat:Category name"  files in that Commons category (and in up to 5 of its sub-categories)
//   anything else        Commons full-text search (CirrusSearch; it is sometimes "too busy", then that query is skipped and the run reports it)
// Output: cache/candidates/<slot>.json, best first (article/main images, Featured > Quality > Valued images, then relevance).
import fs from 'node:fs';
import path from 'node:path';
import { TOOLS_DIR, CACHE_DIR, commonsUrl, getJson, imageInfoForTitles, describePage, licenceAllowed, qualityScore } from './lib.mjs';

const slots = ['slots.json', 'slots-types.json'].flatMap((f) => JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, f), 'utf8')));
const wikipedia = JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, 'slots-wp.json'), 'utf8'));
const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const onlyText = flags.includes('--only-text'); // just the full-text queries, written to <slot>-text.json as an extra pool for pick.mjs
const useText = onlyText || flags.includes('--text'); // full-text search is skipped by default: it is often "too busy" and article/category sources are better
const FILTER = 'LicenseShortName|LicenseUrl|UsageTerms|AttributionRequired|Artist|Credit|ImageDescription|DateTimeOriginal|Restrictions|Copyrighted|NonFree|Categories';
const common = { prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: 1600, iiextmetadatafilter: FILTER };
const BAD_TITLE = /\b(logo|map|diagram|poster|flag|coat of arms|stamp|screenshot|panorama|collage|montage|wallpaper|sketch|painting|drawing|ticket|banner|icon|plan of|route)\b|\.(svg|png|gif|tif|tiff|webp|pdf)$/i;
const isPhotoTitle = (t) => /\.jpe?g$/i.test(t) && !BAD_TITLE.test(t);
const UA_API = 'https://en.wikipedia.org/w/api.php';

async function categoryFiles(name, pages = 2) {
  const out = [];
  let cont = '';
  for (let i = 0; i < pages; i++) {
    const json = await getJson(commonsUrl({ action: 'query', generator: 'categorymembers', gcmtitle: `Category:${name}`, gcmtype: 'file', gcmlimit: 50, ...(cont ? { gcmcontinue: cont } : {}), ...common }));
    out.push(...(json.query?.pages ?? []));
    cont = json.continue?.gcmcontinue;
    if (!cont) break;
  }
  return out;
}

async function subCategories(name) {
  const json = await getJson(commonsUrl({ action: 'query', list: 'categorymembers', cmtitle: `Category:${name}`, cmtype: 'subcat', cmlimit: 20 }));
  return (json.query?.categorymembers ?? []).map((m) => m.title.replace(/^Category:/, ''));
}

async function runCategory(name) {
  let pages = await categoryFiles(name);
  if (pages.length < 20) {
    for (const sub of (await subCategories(name)).slice(0, 5)) pages = pages.concat(await categoryFiles(sub, 1));
  }
  return pages;
}

async function runSearch(text) {
  const json = await getJson(commonsUrl({ action: 'query', generator: 'search', gsrsearch: text, gsrnamespace: 6, gsrlimit: 50, ...common }));
  return [...(json.query?.pages ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
}

// Returns { first: pages from the article itself, rest: pages from the article's Commons category }.
async function runWikipedia(title) {
  const wp = await getJson(`${UA_API}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1', titles: title, prop: 'images|pageprops', imlimit: '100', ppprop: 'wikibase_item' })}`);
  const page = wp.query?.pages?.[0];
  const titles = (page?.images ?? []).map((i) => i.title).filter(isPhotoTitle);
  const qid = page?.pageprops?.wikibase_item;
  let category = null;
  if (qid) {
    const wd = await getJson(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: 'wbgetentities', ids: qid, props: 'claims', format: 'json' })}`);
    const claims = wd.entities?.[qid]?.claims ?? {};
    category = claims.P373?.[0]?.mainsnak?.datavalue?.value ?? null;
    const main = claims.P18?.[0]?.mainsnak?.datavalue?.value;
    if (main) titles.unshift(`File:${main}`);
  }
  const first = titles.length ? await imageInfoForTitles([...new Set(titles)]) : [];
  const rest = category ? await runCategory(category) : [];
  return { first, rest };
}

const STOP = new Set('temple fort park lake garden gardens road street palace beach museum national india indian mumbai delhi bangalore bengaluru hyderabad pune chennai kolkata ahmedabad city view with from near bridge tomb tombs mosque church caves cave north south east west hill hills dargah'.split(' '));
// Words that identify the place in a file name (from the slot's subject, id and queries); files that carry one rank above generic ones from article navboxes.
function nameTokens(slot) {
  const text = [slot.subject, slot.id.replace(/-/g, ' '), ...(wikipedia[slot.id] ?? []), ...slot.queries.filter((q) => !/^(cat|wp):/.test(q))].join(' ').toLowerCase();
  return new Set((text.match(/[a-z]{4,}/g) ?? []).filter((w) => !STOP.has(w)));
}

fs.mkdirSync(path.join(CACHE_DIR, 'candidates'), { recursive: true });
for (const slot of slots) {
  if (wanted.length && !wanted.includes(slot.id)) continue;
  const tokens = slot.kind === 'place' ? nameTokens(slot) : new Set();
  const seen = new Map();
  let order = 0;
  const add = (pages, q, bonus = 0) => {
    for (const page of pages) {
      const d = describePage(page);
      if (!d || seen.has(d.title)) continue;
      d.query = q;
      d.order = order++ - bonus;
      d.editorial = bonus > 0;
      seen.set(d.title, d);
    }
  };
  const problems = [];
  for (const q of [...(wikipedia[slot.id] ?? []).map((t) => `wp:${t}`), ...slot.queries].filter((q) => !onlyText || !/^(cat|wp):/.test(q))) {
    try {
      if (q.startsWith('wp:')) {
        const { first, rest } = await runWikipedia(q.slice(3));
        add(first, q, 1000);
        add(rest, q);
      } else if (q.startsWith('cat:')) add(await runCategory(q.slice(4)), q);
      else if (useText) add(await runSearch(q), q);
    } catch (e) {
      problems.push(`${q}: ${e.message.slice(0, 60)}`);
    }
  }
  const ok = [...seen.values()]
    .filter(
      (d) =>
        d.mime === 'image/jpeg' &&
        Math.max(d.width, d.height) >= 1600 &&
        d.width >= d.height * 1.15 &&
        d.width <= d.height * 2.4 &&
        licenceAllowed(d.license) &&
        d.nonFree !== 'true' &&
        !/personality/i.test(d.restrictions) &&
        !BAD_TITLE.test(d.title),
    )
    .map((d) => ({ ...d, score: qualityScore(d.categories), named: [...tokens].some((t) => d.title.toLowerCase().includes(t)) }))
    .sort((a, b) => Number(b.named) - Number(a.named) || Number(b.editorial) - Number(a.editorial) || b.score - a.score || a.order - b.order)
    .slice(0, 40);
  fs.writeFileSync(path.join(CACHE_DIR, 'candidates', `${slot.id}${onlyText ? '-text' : ''}.json`), JSON.stringify(ok, null, 1));
  console.log(`${slot.id}: ${seen.size} found, ${ok.length} acceptable (${ok.filter((d) => d.editorial).length} from the article, ${ok.filter((d) => d.score > 0).length} with a quality badge)${problems.length ? ` | SKIPPED: ${problems.join('; ')}` : ''}`);
}
