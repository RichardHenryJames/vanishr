/**
 * IRL Around design tokens. One source for web (CSS variables) and mobile (StyleSheet values).
 * Brand colours come from the brief. `textSecondary` in light mode is #6A6C79 (4.6:1 on ivory) instead of the
 * brand #777985 (3.8:1), which fails WCAG AA for body-size text; #777985 stays available as `textTertiary` for large or decorative text.
 */

export const brand = {
  midnight: '#171A2C',
  ivory: '#F4F1EA',
  lime: '#B8F36B',
  violet: '#8D75FF',
  darkSurface: '#202337',
  gray: '#777985',
  coral: '#FF8A4C',
  rose: '#D9366B',
  indigo: '#4B2FD1',
} as const;

export interface ColorTheme {
  background: string; surface: string; surfaceRaised: string; surfaceSunken: string;
  border: string; borderStrong: string;
  text: string; textSecondary: string; textTertiary: string; textOnAccent: string; textOnDark: string;
  accent: string; accentPressed: string; accentSoft: string;
  violet: string; violetSoft: string;
  danger: string; dangerSoft: string; success: string; warning: string;
  overlay: string; scrim: string; inverse: string; inverseText: string;
}

export const light: ColorTheme = {
  background: '#F4F1EA', surface: '#FBF9F4', surfaceRaised: '#FFFFFF', surfaceSunken: '#ECE8DE',
  border: '#E1DCCF', borderStrong: '#C9C3B3',
  text: '#171A2C', textSecondary: '#6A6C79', textTertiary: '#777985', textOnAccent: '#171A2C', textOnDark: '#F4F1EA',
  accent: '#B8F36B', accentPressed: '#A6E050', accentSoft: '#E6F9C9',
  violet: '#8D75FF', violetSoft: '#E8E3FF',
  danger: '#C8362F', dangerSoft: '#F9E1DF', success: '#1C7C44', warning: '#926119',
  overlay: 'rgba(23,26,44,0.55)', scrim: 'rgba(23,26,44,0.72)', inverse: '#171A2C', inverseText: '#F4F1EA',
};

export const dark: ColorTheme = {
  background: '#171A2C', surface: '#202337', surfaceRaised: '#292D45', surfaceSunken: '#12141F',
  border: '#33375A', borderStrong: '#4A4F78',
  text: '#F4F1EA', textSecondary: '#A9ABBA', textTertiary: '#8A8CA0', textOnAccent: '#171A2C', textOnDark: '#F4F1EA',
  accent: '#B8F36B', accentPressed: '#CBF98F', accentSoft: '#2C3A27',
  violet: '#A592FF', violetSoft: '#33305E',
  danger: '#FF7A72', dangerSoft: '#4A2327', success: '#5BD38D', warning: '#F2B84B',
  overlay: 'rgba(0,0,0,0.55)', scrim: 'rgba(0,0,0,0.75)', inverse: '#F4F1EA', inverseText: '#171A2C',
};

export const themes = { light, dark } as const;
export type ThemeName = keyof typeof themes;

/**
 * Manrope (variable) for Latin. Manrope has no Devanagari: Hindi text uses Noto Sans Devanagari (web: next/font/google, loaded only
 * for the `hi` locale; mobile: @expo-google-fonts/noto-sans-devanagari embedded in the build). Same weights 400 to 800.
 */
export const fontFamily = {
  sans: 'Manrope',
  hindi: 'Noto Sans Devanagari',
  mobile: { 400: 'Manrope_400Regular', 500: 'Manrope_500Medium', 600: 'Manrope_600SemiBold', 700: 'Manrope_700Bold', 800: 'Manrope_800ExtraBold' },
  mobileHindi: { 400: 'NotoSansDevanagari_400Regular', 500: 'NotoSansDevanagari_500Medium', 600: 'NotoSansDevanagari_600SemiBold', 700: 'NotoSansDevanagari_700Bold', 800: 'NotoSansDevanagari_800ExtraBold' },
} as const;

export interface TypeStyle { size: number; line: number; weight: 400 | 500 | 600 | 700 | 800; tracking: number; uppercase?: boolean }

/** Sizes in px (web) and dp (mobile). `tracking` in em. */
export const type: Record<
  'display' | 'headline' | 'section' | 'subsection' | 'eventTitle' | 'body' | 'bodyStrong' | 'secondary' | 'meta' | 'label' | 'button' | 'caption',
  TypeStyle
> = {
  display:     { size: 40, line: 44, weight: 800, tracking: -0.025 },   // editorial headings, hero
  headline:    { size: 30, line: 36, weight: 800, tracking: -0.02 },
  section:     { size: 22, line: 28, weight: 800, tracking: -0.015 },   // section headings
  subsection:  { size: 18, line: 24, weight: 700, tracking: -0.01 },
  eventTitle:  { size: 19, line: 24, weight: 700, tracking: -0.01 },
  body:        { size: 16, line: 24, weight: 500, tracking: 0 },
  bodyStrong:  { size: 16, line: 24, weight: 700, tracking: 0 },
  secondary:   { size: 14, line: 20, weight: 500, tracking: 0 },
  meta:        { size: 13, line: 18, weight: 600, tracking: 0 },        // date, venue, distance
  label:       { size: 12, line: 16, weight: 800, tracking: 0.06, uppercase: true },
  button:      { size: 16, line: 20, weight: 700, tracking: 0 },
  caption:     { size: 12, line: 16, weight: 500, tracking: 0 },
};

/** 4-pt grid. */
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 7: 32, 8: 40, 9: 56, 10: 72 } as const;

/** Restrained rounding: cards 16, controls 12, pills only for chips and avatars. */
export const radius = { xs: 6, sm: 10, md: 12, card: 16, lg: 20, xl: 28, pill: 999 } as const;

export const shadow = {
  card: { web: '0 1px 2px rgba(23,26,44,0.06), 0 6px 20px rgba(23,26,44,0.07)', native: { y: 4, blur: 14, opacity: 0.08, elevation: 2 } },
  raised: { web: '0 10px 40px rgba(23,26,44,0.18)', native: { y: 10, blur: 28, opacity: 0.18, elevation: 8 } },
} as const;

export const motion = { fast: 120, base: 200, slow: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)' } as const;

export const layout = {
  mobileMax: 639,
  tabletMin: 640,
  desktopMin: 1024,
  wideMin: 1280,
  contentMax: 1180,
  sidebar: 264,
  rightRail: 340,
  bottomNav: 64,
  tapTarget: 44,
} as const;

/** Aspect ratios used for covers so layouts do not shift while images load. */
export const aspect = { hero: 4 / 5, heroWide: 16 / 9, card: 4 / 3, tile: 1, venue: 3 / 2 } as const;

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

/** CSS custom properties for a theme, e.g. { '--color-background': '#F4F1EA', ... }. */
export function cssVariables(theme: ThemeName): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(themes[theme])) out[`--color-${kebab(k)}`] = v;
  return out;
}
