// Fails (exit 1) when brand/tokens.json diverges from packages/shared/src/tokens.ts, or when a hard-coded colour in src/ is not a brand colour.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND_DIR } from '../lib/text.mjs';
import { diffTokens, loadBrandTokens, loadSharedColours } from '../lib/tokens.mjs';

const shared = await loadSharedColours();
const local = loadBrandTokens();
const problems = diffTokens(shared, local);

// The hand-authored SVGs in src/ may only use literal colours that exist in the shared tokens (or placeholders such as @ink@).
const allowed = new Set(Object.values(shared).flatMap((g) => Object.values(g)).filter((v) => /^#[0-9a-f]{6}$/i.test(v)).map((v) => v.toLowerCase()));
allowed.add('#ffffff');
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
for (const file of walk(join(BRAND_DIR, 'src')).filter((f) => f.endsWith('.svg'))) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/#[0-9a-fA-F]{6}\b/g)) {
    if (!allowed.has(m[0].toLowerCase())) problems.push(`${file.replace(BRAND_DIR, 'brand')}: colour ${m[0]} is not a token in packages/shared/src/tokens.ts`);
  }
}

if (problems.length) {
  console.error('Brand tokens diverge from packages/shared/src/tokens.ts:\n  ' + problems.join('\n  '));
  console.error('Run "npm run tokens" in brand/ to mirror tokens.ts (and review the change).');
  process.exit(1);
}
console.log(`tokens OK: brand/tokens.json matches packages/shared/src/tokens.ts (${Object.keys(shared.brand).length} brand + ${Object.keys(shared.light).length} light + ${Object.keys(shared.dark).length} dark colours)`);
