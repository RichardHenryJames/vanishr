// Record reviewed picks in selection.json. Usage: node pick.mjs <slotId> <idx[,idx...]> ["alt text for 1st pick" "alt for 2nd" ...]
// idx are the numbers printed on the contact sheet (position in cache/candidates/<slot>.json); "<otherSlot>:<idx>" takes a candidate from another slot's pool.
// Place photos get the alt "<subject>, <city>" unless alt text is given; category photos need alt text.
import fs from 'node:fs';
import path from 'node:path';
import { TOOLS_DIR, CACHE_DIR } from './lib.mjs';
import { CITIES } from './cities.mjs';

const [slotId, idxArg, ...alts] = process.argv.slice(2);
const slots = ['slots.json', 'slots-types.json'].flatMap((f) => JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, f), 'utf8')));
const slot = slots.find((s) => s.id === slotId);
if (!slot) throw new Error(`unknown slot ${slotId}`);
const file = path.join(TOOLS_DIR, 'selection.json');
const selection = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};

if (idxArg === '-') {
  delete selection[slotId];
} else {
  selection[slotId] = idxArg.split(',').map((s, k) => {
    const [src, n] = s.includes(':') ? s.split(':') : [slotId, s];
    const cands = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'candidates', `${src}.json`), 'utf8'));
    const c = cands[Number(n)];
    if (!c) throw new Error(`no candidate #${n} for ${src}`);
      const city = slot.kind === 'place' ? CITIES[slot.city].name : null;
      const alt = alts[k] ?? (slot.kind === 'place' ? (slot.subject.includes(city.split(' ')[0]) ? slot.subject : `${slot.subject}, ${city}`) : null);
    if (!alt) throw new Error(`category photos need alt text (pick #${s})`);
    console.log(`${slotId} #${s}: ${c.title} | ${c.width}x${c.height} | ${c.license} | ${c.artist.slice(0, 40)}`);
    return { title: c.title, alt };
  });
}
const ordered = Object.fromEntries(slots.filter((s) => selection[s.id]).map((s) => [s.id, selection[s.id]]));
fs.writeFileSync(file, JSON.stringify(ordered, null, 1) + '\n');
console.log(`selection.json: ${Object.keys(ordered).length} slots, ${Object.values(ordered).flat().length} images`);
