# Notes from the brand stream (for the lead)

Nothing here was applied outside `brand/**`, `docs/irl/BRAND.md` and `docs/irl/progress/brand.md`.

## 1. `brand/dist` is committed on purpose

The root `.gitignore` ignores every `dist/`. `brand/dist` is the hand-off point other streams copy from, so `brand/.gitignore` re-includes it (`!dist/`; verified with `git check-ignore`, so no root change is needed). If you prefer not to commit generated files, delete `brand/.gitignore`; the build reproduces everything with `cd brand; npm install; npm run build` (about 20 s).

## 2. Colour tokens (`packages/shared/src/tokens.ts`, yours)

Computed WCAG ratios are in `docs/irl/BRAND.md` section 2. Two light-theme semantic colours fail AA for text on ivory:

| Token | Now | Ratio on ivory | Suggested | Ratio |
|---|---|---|---|---|
| `light.success` | `#1F8A4C` | 3.88:1 | `#1C7C44` | 4.64:1 |
| `light.warning` | `#B7791F` | 3.23:1 | `#926119` | 4.72:1 |

`light.danger` `#C8362F` passes (4.63:1). Alternative: keep them for icons and fills only and set the text in midnight. Dark theme semantic colours all pass. `brand/tokens.json` mirrors `tokens.ts`; after you change colours run `cd brand; npm run tokens; npm run build` (the build fails with a clear message until `tokens.json` is re-synced).

## 3. For `apps/mobile`

* Copy from `brand/dist/expo/` (icon, adaptive icon foreground, background and monochrome, notification icon) and `brand/dist/splash/splash-icon-on-{ivory,midnight}.png`. Config recipe in BRAND.md section 9 (check key names against the installed Expo SDK; not tested here).
* Brand moments from UX-BAR: `brand/dist/logo/layers/irl-symbol-{ring,you,spark}-{light-bg,dark-bg}.svg` are the three layers of the symbol on the shared 120 grid, for the splash ring animation and the brand-ring pull-to-refresh.
* Venue art: `brand/dist/venue-art/<type>.svg` and `<type>-dark.svg` plus `venue-art.json` (SVG only; needs react-native-svg or expo-image with SVG; PNG was dropped because it was 100 to 230 KB per card). Pattern and gradient rendering on a device is the one thing I could not verify.
* Empty states: `brand/dist/empty-states/*.svg` (+ `-dark`), under 2 KB each, decorative (`aria-hidden`).

## 3b. For `apps/web`

Copy `brand/dist/web/*` to `public/`, the logo SVGs from `brand/dist/logo/svg/`, and `brand/dist/social/og-default-{ivory,midnight}-1200x630.png` for the default Open Graph image (use an absolute URL). Head-tag snippet in BRAND.md section 9.

## 4. Decisions needed

* **Hindi in images and Hindi font.** Manrope has no Devanagari, so the brand images (OG, story, banners) carry the English tagline only. A Hindi OG variant, and Hindi UI text, need a Devanagari face (recommendation: Noto Sans Devanagari, OFL, weights 500 and 700). If you want it, add the font under `brand/fonts` (with its licence) and I (or the next brand pass) outline a Hindi variant of the tagline.
* **iOS 18 dark and tinted icon variants** are not produced (only the standard icon). Easy to add if the iOS build matters.
* **API contract:** none. Venue art ids and icon names were cross-checked against `V1004__irl_places.sql` by `npm run verify`; if V1004 gains or renames a venue type the verify step fails until `brand/src/venue-art.json`, `brand/src/venue-icons.svg` and the id list in `brand/verify.mjs` are updated.

## 5. Gotchas

* `brand/` needs Node 22.18 or newer: it imports `packages/shared/src/tokens.ts` directly (Node strips the types). Node 26 was used here.
* `@resvg/resvg-js` returns premultiplied pixels; `brand/lib/render.mjs` demultiplies them (without that every transparent PNG gets dark edge fringes). Keep that if anyone swaps the rasteriser.
