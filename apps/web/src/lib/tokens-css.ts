import { cssVariables, layout, radius, shadow, type as typeScale } from '@irl/shared/tokens';

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

/** `--color-background` from `cssVariables()` becomes `--irl-background`; Tailwind's `@theme inline` block maps these to utilities. */
const rename = (vars: Record<string, string>) =>
  Object.entries(vars)
    .map(([key, value]) => `${key.replace('--color-', '--irl-')}:${value}`)
    .join(';');

/**
 * Every design token of `@irl/shared` as CSS custom properties. The root layout inlines this string, so web and mobile
 * share one source and no component carries a hard-coded colour, size or radius.
 */
export function tokensCss(): string {
  const light = rename(cssVariables('light'));
  const dark = rename(cssVariables('dark'));
  const text = Object.entries(typeScale)
    .map(([name, s]) => {
      const n = kebab(name);
      // `--irl-text-secondary` is already the secondary text colour, so that one size gets a suffix.
      const sizeVar = name === 'secondary' ? `--irl-text-${n}-size` : `--irl-text-${n}`;
      return `${sizeVar}:${s.size / 16}rem;--irl-text-${n}-lh:${s.line / 16}rem;--irl-text-${n}-ls:${s.tracking}em;--irl-text-${n}-fw:${s.weight}`;
    })
    .join(';');
  const radii = Object.entries(radius)
    .map(([name, px]) => `--irl-radius-${name}:${px === 999 ? '999px' : `${px / 16}rem`}`)
    .join(';');
  const shadows = `--irl-shadow-card:${shadow.card.web};--irl-shadow-raised:${shadow.raised.web}`;
  // Devanagari has stacked matras and conjuncts: lines need at least 1.5x the size and negative tracking would collide the marks.
  const hindi = Object.entries(typeScale)
    .map(([name, s]) => `--irl-text-${kebab(name)}-lh:${Math.max(s.line, Math.round(s.size * 1.5)) / 16}rem;--irl-text-${kebab(name)}-ls:0em`)
    .join(';');
  const sizes = `--irl-content-max:${layout.contentMax}px;--irl-sidebar:${layout.sidebar}px;--irl-right-rail:${layout.rightRail}px;--irl-bottom-nav:${layout.bottomNav}px;--irl-tap:${layout.tapTarget}px`;
  return [
    `:root{${text};${radii};${shadows};${sizes};${light};color-scheme:light}`,
    `:root[lang=hi]{${hindi}}`,
    `:root[data-theme=dark]{${dark};color-scheme:dark}`,
    `@media (prefers-color-scheme:dark){:root:not([data-theme]){${dark};color-scheme:dark}}`,
  ].join('\n');
}
