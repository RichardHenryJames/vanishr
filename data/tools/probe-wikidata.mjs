// Search Wikidata and print items with coordinates. Usage: node probe-wikidata.mjs "query 1" "query 2" ...
import { getJson } from './lib.mjs';

for (const q of process.argv.slice(2)) {
  const search = await getJson(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: 'query', list: 'search', srsearch: q, srlimit: '5', format: 'json' })}`, 'wikidata');
  const ids = (search.query?.search ?? []).map((s) => s.title);
  console.log(`\n"${q}" -> ${ids.length}`);
  if (!ids.length) continue;
  const items = await getJson(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: 'wbgetentities', ids: ids.join('|'), props: 'labels|descriptions|claims', languages: 'en', format: 'json' })}`, 'wikidata');
  for (const id of ids) {
    const e = items.entities?.[id];
    const c = e?.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
    console.log(`  ${id} ${e?.labels?.en?.value ?? ''} | ${e?.descriptions?.en?.value ?? ''} | ${c ? `${c.latitude.toFixed(5)},${c.longitude.toFixed(5)}` : 'no coordinates'}`);
  }
}
