// Empty-state illustrations: nine calm SVGs (no events, no plans, no communities, no activity, no results, offline, error, nobody going, sign in),
// each in a light and a dark variant, filled from the shared colour tokens. Budget: under 8 KB per file.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND_DIR } from '../lib/text.mjs';
import { emit } from '../lib/emit.mjs';
import { tokens } from '../lib/brand.mjs';

export const EMPTY_STATES = [
  ['no-events', 'No events yet: a calendar with one open day.'],
  ['no-plans', 'No plans yet: a route to a place worth going.'],
  ['no-communities', 'No communities yet: three people and a way to add one more.'],
  ['no-activity', 'No activity yet: a quiet bell.'],
  ['no-results', 'No search results: a magnifier over an empty list.'],
  ['offline', 'Offline: a cloud with the connection cut.'],
  ['error', 'Something went wrong: the ring is there, a spark slipped off it.'],
  ['nobody-going', 'Nobody is going yet: be the first.'],
  ['sign-in-required', 'Sign-in required: a lock with a lime keyhole.'],
];

const roles = (theme) => {
  const t = tokens[theme];
  return {
    disc: theme === 'light' ? t.surfaceSunken : t.surface,
    paper: theme === 'light' ? t.surfaceRaised : t.surfaceRaised,
    ink: t.text,
    line: t.borderStrong,
    lime: tokens.brand.lime,
    violet: t.violet,
    soft: t.accentSoft,
    mute: t.textTertiary,
  };
};

export function buildEmptyStates() {
  const dir = join(BRAND_DIR, 'src', 'empty-states');
  const present = new Set(readdirSync(dir).filter((f) => f.endsWith('.svg')).map((f) => f.replace('.svg', '')));
  for (const [name, use] of EMPTY_STATES) {
    if (!present.has(name)) throw new Error(`missing src/empty-states/${name}.svg`);
    const source = readFileSync(join(dir, `${name}.svg`), 'utf8').replace(/<!--[\s\S]*?-->\s*/g, '');
    for (const theme of ['light', 'dark']) {
      const c = roles(theme);
      const svg = source.replace(/@(\w+)@/g, (m, k) => {
        if (!(k in c)) throw new Error(`unknown colour role ${m} in ${name}.svg`);
        return c[k];
      });
      const bytes = Buffer.byteLength(svg);
      if (bytes >= 8 * 1024) throw new Error(`${name} ${theme} is ${bytes} bytes, the budget is 8 KB`);
      emit(`empty-states/${name}${theme === 'dark' ? '-dark' : ''}.svg`, svg, `Empty-state illustration, ${theme} theme. ${use} Decorative (aria-hidden): the screen carries the localised sentence and the action.`);
    }
  }
}

export default buildEmptyStates;
