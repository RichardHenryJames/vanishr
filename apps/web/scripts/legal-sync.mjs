// Copies the legal drafts that the web publishes from docs/irl/legal into src/content/legal. Run after editing a draft:
//   npm run legal:sync
// The Hindi versions (src/content/legal/hi) are written by hand; a test checks that both languages cover the same pages.
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(web, '..', '..', 'docs', 'irl', 'legal');
const target = path.join(web, 'src', 'content', 'legal');
const PAGES = ['privacy', 'terms', 'community-guidelines', 'child-safety', 'delete-account', 'support'];

mkdirSync(target, { recursive: true });
for (const page of PAGES) copyFileSync(path.join(source, `${page}.md`), path.join(target, `${page}.md`));
