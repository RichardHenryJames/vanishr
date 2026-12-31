// Record reviewed picks in selection.json. Usage: node pick.mjs <slotId> <idx[,idx...]> ["alt text for 1st pick" "alt for 2nd" ...]
// idx are the numbers printed on the contact sheet (position in cache/candidates/<slot>.json); "<otherSlot>:<idx>" takes a candidate from another slot's pool.
// Place photos get the alt "<subject>, <city>" unless alt text is given; category photos need alt text.
// Batch mode for curated places: node pick.mjs --places <list.json>, a list of
//   { "city": "blr", "place": "Curated title", "title": "File:....jpg", "alt"?: "...", "crop"?: [left, top, width, height] }
// A missing place slot is added to slots.json (subject = the title without brackets, so build-curated.mjs finds the photo by
// name); "title": null removes the place's picks.
import fs from 'node:fs';
import path from 'node:path';
import { TOOLS_DIR, CACHE_DIR } from './lib.mjs';
import { CITIES } from './cities.mjs';
import { similarity } from './names.mjs';

const [slotId, idxArg, ...alts] = process.argv.slice(2);
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, f), 'utf8'));
const slots = ['slots.json', 'slots-types.json'].flatMap(readJson);
const file = path.join(TOOLS_DIR, 'selection.json');
const selection = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const save = (all) => {
  const ordered = Object.fromEntries(all.filter((s) => selection[s.id]).map((s) => [s.id, selection[s.id]]));
  fs.writeFileSync(file, JSON.stringify(ordered, null, 1) + '\n');
  console.log(`selection.json: ${Object.keys(ordered).length} slots, ${Object.values(ordered).flat().length} images`);
};
const placeAlt = (subject, code) => {
  const alt = subject.includes(CITIES[code].name.split(' ')[0]) ? subject : `${subject}, ${CITIES[code].name}`;
  return alt.length >= 10 ? alt : `${alt}, photo of this place`;
};

if (slotId === '--places') {
  const bare = (s) => s.replace(/\s*\(.*?\)/g, '').trim();
  const slug = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const added = [];
  for (const item of JSON.parse(fs.readFileSync(idxArg, 'utf8'))) {
    if (!CITIES[item.city]) throw new Error(`unknown city ${item.city}`);
    const subject = bare(item.place);
    let slot = slots.find((s) => s.kind === 'place' && s.city === item.city && similarity(bare(s.subject), subject) >= 92);
    if (!slot) {
      if (item.title === null) continue;
      const base = slug(subject);
      slot = { id: slots.some((s) => s.id === base) ? `${base}-${item.city}` : base, kind: 'place', city: item.city, subject, queries: [`${subject} ${CITIES[item.city].name}`] };
      slots.push(slot);
      added.push(slot);
    }
    if (item.title === null) delete selection[slot.id];
    else {
      const old = selection[slot.id]?.[0]?.title;
      if (old && old !== item.title) console.log(`replaced ${slot.id}: ${old} -> ${item.title}`);
      selection[slot.id] = [{ title: item.title, alt: item.alt ?? placeAlt(slot.subject, slot.city), ...(item.crop ? { crop: item.crop } : {}) }];
    }
  }
  if (added.length) {
    const slotsFile = path.join(TOOLS_DIR, 'slots.json');
    const text = fs.readFileSync(slotsFile, 'utf8');
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const line = (s) => `  { "id": ${JSON.stringify(s.id)}, "kind": "place", "city": ${JSON.stringify(s.city)}, "subject": ${JSON.stringify(s.subject)}, "queries": ${JSON.stringify(s.queries)} }`;
    fs.writeFileSync(slotsFile, `${text.slice(0, text.lastIndexOf(']')).trimEnd()},${eol}${added.map(line).join(`,${eol}`)}${eol}]${eol}`);
    console.log(`slots.json: added ${added.length} place slots`);
  }
  const order = ['slots.json', 'slots-types.json'].flatMap(readJson);
  save(order);
  process.exit(0);
}

const slot = slots.find((s) => s.id === slotId);
if (!slot) throw new Error(`unknown slot ${slotId}`);

if (idxArg === '-') {
  delete selection[slotId];
} else {
  selection[slotId] = idxArg.split(',').map((s, k) => {
    const [src, n] = s.includes(':') ? s.split(':') : [slotId, s];
    const cands = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'candidates', `${src}.json`), 'utf8'));
    const c = cands[Number(n)];
    if (!c) throw new Error(`no candidate #${n} for ${src}`);
    const alt = alts[k] ?? (slot.kind === 'place' ? placeAlt(slot.subject, slot.city) : null);
    if (!alt) throw new Error(`category photos need alt text (pick #${s})`);
    console.log(`${slotId} #${s}: ${c.title} | ${c.width}x${c.height} | ${c.license} | ${c.artist.slice(0, 40)}`);
    return { title: c.title, alt };
  });
}
save(slots);
