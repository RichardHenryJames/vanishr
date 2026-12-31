// Name matching shared by the curated-data tools (the places import uses the same idea, see Duplicates.java).

const DESCRIPTORS = new Set(['restaurant', 'cafe', 'hotel', 'veg', 'pure', 'family', 'bar', 'cinema', 'multiplex', 'theatre', 'theater', 'mall',
  'botanical', 'garden', 'park', 'lake', 'fort', 'temple', 'mandir', 'museum', 'palace', 'memorial', 'national', 'zoological', 'market', 'stadium',
  'complex', 'shopping', 'sport', 'of', 'and']);

/** Lower-case words without accents, punctuation, "the" and plural endings; vowel signs of Indic scripts are kept. */
export function words(name) {
  return (name ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '')
    .split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w && w !== 'the').map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

/** 100 same words, 92 same letters, 80 one name is the other plus descriptive words, 0 otherwise. */
export function similarity(a, b) {
  const x = words(a), y = words(b);
  if (!x.length || !y.length) return 0;
  if (x.join(' ') === y.join(' ')) return 100;
  if (x.join('') === y.join('')) return 92;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  const set = new Set(l);
  if (s.every((w) => set.has(w)) && !s.every((w) => DESCRIPTORS.has(w)) && l.filter((w) => !s.includes(w)).every((w) => DESCRIPTORS.has(w))) return 80;
  return 0;
}
