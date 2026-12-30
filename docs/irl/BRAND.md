# IRL Around: brand guide

Source of truth for the identity. Assets live in [`brand/`](../../brand) (SVG sources in `src/`, generated exports in `dist/`), colour and type tokens in `packages/shared/src/tokens.ts` (mirrored by `brand/tokens.json`, checked on every build).

**Name:** IRL Around. **Tagline:** *Find your people. Discover your city. Make real plans.*
**Personality:** premium, modern, editorial, social. Youthful, never childish. Minimal but expressive. International (the English wordmark has no local-language dependency).

Contents: [1 The mark](#1-the-mark) · [2 Colour](#2-colour) · [3 Typography](#3-typography) · [4 Do and don't](#4-do-and-dont) · [5 Usage on light, dark and photography](#5-usage-on-light-dark-and-photography) · [6 App icon, splash and store art](#6-app-icon-splash-and-store-art) · [7 Venue art kit](#7-venue-art-kit) · [8 Empty-state illustrations](#8-empty-state-illustrations) · [9 Integration recipes](#9-integration-recipes) · [10 Every exported file](#10-every-exported-file) · [11 Build, verify, extend](#11-build-verify-extend) · [12 Not verifiable without a device](#12-what-cannot-be-verified-without-a-real-device)

## 1. The mark

### Story

IRL means *in real life*. The symbol, two friends inside a map pin, says what the app does at a glance:

* **the pin:** places near you, and the things to do there;
* **the two friends:** people to go with.

It was chosen by the owner (December 2026) over the earlier ring mark (the Orbit), which said neither. The app icon is a white pin with an indigo and a rose friend on a coral-to-rose field. Elsewhere the pin is rose with white friends, and one-colour versions cut the friends out of the pin.

### Construction

Drawn by hand on a 120 unit square in `brand/src/symbol.svg`: a single pin path with the friends as even-odd holes (so one-colour, themed and notification icons keep them), then the two friends filled on top. The artwork is 99 units tall (10.5 to 109.5); its farthest points are 50 units from the centre, which the safe zones use (checked by `npm run verify`). `symbol-small.svg` has bigger friends and a wider gap for 16 to 48 px.

### Lock-ups

| Lock-up | File stem | Rule |
|---|---|---|
| Primary horizontal | `irl-around-horizontal-*` | Symbol left, name right. Name height (cap height) is 43 percent of the symbol height; gap is 30 percent of the symbol height. |
| Stacked | `irl-around-stacked-*` | Symbol above the name, centred; for square spaces (store pages, posters, story). |
| Compact wordmark | `irl-wordmark-*` | "IRL" alone for tight horizontal spaces such as a 120 px wide header; no symbol. |
| Symbol | `irl-symbol-*`, `irl-symbol-small-*` | App icons, avatars, favicons, loaders. Use the small cut below 48 px. |

The name is set in Manrope: **IRL** ExtraBold 800, **Around** Medium 500, tracking -0.02 em, outlined to paths (no font is needed to display any logo file). Colour versions: `light-bg` (rose pin, midnight name, on ivory or white), `dark-bg` (rose pin, ivory name, on midnight), `mono-midnight`, `mono-white`. In the mono versions the friends are cut out of the pin.

![Lock-ups on ivory, midnight, lime and a photograph](../../brand/review/logo-lockups.png)

### Clear space and minimum sizes

![Clear space and minimum sizes](../../brand/docs/clear-space-and-min-size.png)

* **Clear space:** a third of the symbol height free on every side of any lock-up. Nothing enters it: no edge, no text, no other logo.
* **Minimum sizes:** symbol 16 px (always the small cut below 48 px); horizontal lock-up with a 24 px symbol (about 102 px wide); stacked lock-up with a 40 px symbol; compact wordmark 40 px wide. In print: symbol 6 mm, horizontal lock-up 25 mm wide.
* The animation layers `logo/layers/irl-symbol-{pin,you,friend}-*.svg` share the 120 unit grid so the splash can drop the pin and pop each friend in.

## 2. Colour

| Role | Token | Hex | Use |
|---|---|---|---|
| **Midnight Navy** | `brand.midnight` | `#171A2C` | Dark mode background, text on light, selected sections, app icon field |
| **Warm Ivory** | `brand.ivory` | `#F4F1EA` | The main light background. Ivory is the default; do not make everything dark |
| **Electric Lime** | `brand.lime` | `#B8F36B` | The recognisable accent: primary action fill, selection, the spark, the Create button. Pressed `#A6E050` (light) and `#CBF98F` (dark) |
| **Soft Violet** | `brand.violet` | `#8D75FF` | Sparingly: music and nightlife tints, one secondary highlight per screen. Dark mode uses `#A592FF` |
| Dark surface | `brand.darkSurface` | `#202337` | Cards and sheets on midnight |
| Brand grey | `brand.gray` | `#777985` | Large or decorative grey only (see contrast) |
| Secondary text on ivory | `light.textSecondary` | `#6A6C79` | Body-size secondary text on ivory. Darker than the brand grey on purpose |

Proportions on a typical screen: ivory (or midnight in dark mode) about 60 to 70 percent, the opposite tone 25 to 30 percent, lime 5 to 10 percent, violet under 3 percent. The lime accent is constant across both themes.

**Why `#6A6C79` and not `#777985`:** the brand grey is 3.8:1 on ivory, below the 4.5:1 AA minimum for body-size text; `#6A6C79` is 4.6:1. The brand grey stays available as `textTertiary` for large or decorative use.

### Contrast (computed, WCAG 2.x relative luminance)

Generated from `tokens.json` by `npm run docs` in `brand/`; `npm run verify` also asserts the promised pairs.

<!-- GENERATED:contrast:start -->
| Foreground | Background | Ratio | WCAG 2.x | Use |
|---|---|---|---|---|
| Text midnight `#171A2C` | Ivory `#F4F1EA` | **15.25:1** | AAA | All body and headline text in light mode |
| Secondary text `#6A6C79` | Ivory `#F4F1EA` | **4.62:1** | AA | Body-size secondary text, meta, captions (use this one, not the brand grey) |
| Brand grey `#777985` | Ivory `#F4F1EA` | **3.83:1** | AA large / graphics only | Large type (24 px+ or 18.7 px bold) and decoration only; fails for body-size text |
| Secondary text `#6A6C79` | White card `#FFFFFF` | **5.21:1** | AA | Secondary text on cards |
| Tertiary text `#777985` | Surface `#FBF9F4` | **4.11:1** | AA large / graphics only | Placeholders and disabled hints (not required to be read) |
| Midnight `#171A2C` | Electric lime `#B8F36B` | **13.17:1** | AAA | Text and icons on lime buttons, chips and the Create button |
| Electric lime `#B8F36B` | Ivory `#F4F1EA` | **1.16:1** | fails: decoration only | Never as text or an icon on ivory; fills and rings only, always next to midnight |
| Soft violet `#8D75FF` | Ivory `#F4F1EA` | **3.04:1** | AA large / graphics only | Graphic accent only, never text; text on violet fills is midnight |
| Midnight `#171A2C` | Soft violet `#8D75FF` | **5.01:1** | AA | Text on violet fills |
| Danger `#C8362F` | Ivory `#F4F1EA` | **4.63:1** | AA | Error text on ivory |
| Success `#1C7C44` | Ivory `#F4F1EA` | **4.64:1** | AA | Success text on ivory |
| Warning `#926119` | Ivory `#F4F1EA` | **4.72:1** | AA | Warning icon and text on ivory (keep text 16 px bold+ or pair with an icon and midnight label) |
| Text ivory `#F4F1EA` | Midnight `#171A2C` | **15.25:1** | AAA | All body and headline text in dark mode |
| Secondary text `#A9ABBA` | Midnight `#171A2C` | **7.55:1** | AAA | Secondary text in dark mode |
| Secondary text `#A9ABBA` | Dark surface `#202337` | **6.80:1** | AA | Secondary text on cards in dark mode |
| Tertiary text `#8A8CA0` | Midnight `#171A2C` | **5.19:1** | AA | Placeholders and disabled hints |
| Electric lime `#B8F36B` | Midnight `#171A2C` | **13.17:1** | AAA | Accent text, icons, rings and the spark on midnight |
| Violet (dark) `#A592FF` | Midnight `#171A2C` | **6.68:1** | AA | Accent text and icons on midnight |
| Danger (dark) `#FF7A72` | Midnight `#171A2C` | **6.78:1** | AA | Error text on midnight |
| Success (dark) `#5BD38D` | Midnight `#171A2C` | **9.13:1** | AAA | Success text on midnight |
| Warning (dark) `#F2B84B` | Midnight `#171A2C` | **9.61:1** | AAA | Warning text on midnight |
| White `#FFFFFF` | Midnight `#171A2C` | **17.21:1** | AAA | White text on the dark scrim over photography |
<!-- GENERATED:contrast:end -->

Rules that follow from the table: lime is never text or an icon on ivory (it is a fill, always touching midnight type or a midnight ring); text on lime is midnight; violet is never body text on ivory; white caption text only on the venue art and on a scrim.

## 3. Typography

**Manrope** (variable, OFL licence kept next to the font in `brand/fonts/OFL.txt` and in `android/app/src/main/assets/legal/MANROPE-OFL.txt`). Weights 400, 500, 600, 700, 800. Large display type uses ExtraBold with tight tracking; body is Medium; labels are ExtraBold uppercase with +6 percent tracking. The scale is the one in `tokens.ts` (4-pt grid), listed here so designers do not need to open code:

<!-- GENERATED:type:start -->
| Style | Size / line (px or dp) | Weight | Tracking | Use |
|---|---|---|---|---|
| `display` | 40 / 44 | 800 | -0.025 em | Editorial headings, hero titles |
| `headline` | 30 / 36 | 800 | -0.02 em | Page titles |
| `section` | 22 / 28 | 800 | -0.015 em | Section headings (rails) |
| `subsection` | 18 / 24 | 700 | -0.01 em | Sub headings, sheet titles |
| `eventTitle` | 19 / 24 | 700 | -0.01 em | Event and place titles on cards |
| `body` | 16 / 24 | 500 | 0 em | Running text |
| `bodyStrong` | 16 / 24 | 700 | 0 em | Emphasis inside body text |
| `secondary` | 14 / 20 | 500 | 0 em | Secondary copy under titles |
| `meta` | 13 / 18 | 600 | 0 em | Date, venue, distance chips |
| `label` | 12 / 16 | 800 | +0.06 em, UPPERCASE | Overlines and tab labels (uppercase) |
| `button` | 16 / 20 | 700 | 0 em | Button text |
| `caption` | 12 / 16 | 500 | 0 em | Captions, legal, timestamps |
<!-- GENERATED:type:end -->

* Manrope has no Devanagari glyphs, so Hindi text falls back to a Devanagari face (Noto Sans Devanagari, OFL, weights 500 and 700 is the recommendation); give Hindi lines about 8 percent more line height. No Hindi is baked into any exported image, so every image works in both languages.
* Numbers are localised in the UI; the brand images use none.
* Logos and the images in `dist` contain outlined text only, no live font.

## 4. Do and don't

**Do**

* Use the supplied files; never redraw the mark.
* Put the symbol on ivory, midnight, lime or a photograph with enough tonal contrast (use `mono-white` over busy photography, over a scrim if the photo is light).
* Let the pin carry the colour in a logo lock-up; keep the name midnight or ivory.
* Use the small cut below 48 px and the `logo/layers` files for motion.
* Give every image a considered crop: a big symbol cropped by an edge is fine (the OG image does it), cropped friends are not.

**Don't**

![Misuse examples](../../brand/docs/misuse.png)

* Stretch, rotate, outline, add shadows or glows, or recolour the pin (the only colour versions are the supplied ones).
* Put lime text or a lime-only mark on ivory (1.16:1).
* Put the midnight logo on a dark photo.
* Change the wordmark's font, weight, tracking or spacing; do not write the name in all caps or as one word.
* Add the lime to text, backgrounds that fill a whole screen, or more than one decoration per view.
* Use stock photography or fabricated event content in brand assets.

## 5. Usage on light, dark and photography

| Background | Logo file | Notes |
|---|---|---|
| Ivory `#F4F1EA`, white, light surfaces | `*-light-bg` | Default. |
| Midnight `#171A2C`, dark surfaces `#202337` | `*-dark-bg` | Rose pin stays rose. |
| Electric lime | `*-mono-midnight` | One colour, the friends are cut out. |
| Photography | `*-mono-white` over a darkened area or the app scrim (`rgba(23,26,44,0.72)`) | If the area is light, use `*-mono-midnight`. Never place the two-colour logo on a busy photo. |
| Print, stamps, emboss | `*-mono-midnight` or `*-mono-white` | |

Photography itself: edge-to-edge, one considered scrim (bottom, midnight), white text on the scrim; a stand-in photo of the venue type is labelled "Representative image"; the venue art is the fallback (UX-BAR section 5).

## 6. App icon, splash and store art

* **App icon:** a white pin with an indigo (`#4B2FD1`) and a rose (`#D9366B`) friend on a field from coral (`#FF8A4C`, top left) to rose (bottom right); the pin is 74 percent of the canvas. The iOS and Play files are opaque and full-bleed: the stores apply the corner mask, so never pre-round them.
* **Android adaptive icon:** foreground 432 x 432 on the 108 dp grid, the pin inside the 66 dp (264 px) safe circle; background layer the coral-to-rose field; monochrome layer a single colour on transparent for Android 13 themed icons. `npm run review` renders the layers under circle, squircle, rounded-square and teardrop masks with the safe circle drawn: `brand/review/adaptive-icon-masks.png` and `adaptive-icon-monochrome-themed.png`.
* **Notification icon:** white on transparent, small optical cut (Android shows alpha only).
* **Splash:** a transparent square image with the rose pin and white friends inside the central two-thirds circle, drawn on flat midnight or flat ivory. The previews `splash-preview-*.png` are for review only.
* **Social, store and share images** (all use the same system: lock-up top left, tagline in ExtraBold with "real plans." highlighted in lime, a big ring echoing "around you" with faint orbit lines): Open Graph default (ivory and midnight), X header, LinkedIn banner, Google Play feature graphic, three avatars, two Instagram story templates (lock-up and tagline only, inside the story safe area; no fake event content).

## 7. Venue art kit

When there is no image at all (or it fails to load), the apps show a designed 4:3 card instead of a grey box. One per venue type of `irl.venue_types` (V1004), in a light and a dark variant: `brand/dist/venue-art/<id>.svg` and `<id>-dark.svg`, indexed by `venue-art.json`.

**Anatomy:** a gradient from the category colour (V1003) to a deep tone of it; a faint pattern that differs per type (dots, scallops, waves, chevrons, rays, grid, stripes, squares, confetti, plus, lines); a soft glow; the brand ring with its lime spark biting the notch (the spark turns ivory on green and yellow cards where lime would vanish); a large hand-drawn geometric glyph; and a bottom shade, so the lower 228 px (`textZone.top` 372 of 600) is calm space for white captions. The dark variant keeps the hue but goes deep, with a tinted-ivory glyph, so it does not glare in dark mode.

**Rules:** 800 x 600 viewBox (4:3), SVG only (gradients, patterns and plain shapes: no filters, masks or fonts, which react-native-svg and `expo-image` should render; see section 12). PNG exports were left out on purpose: gradients compress badly, each card was 100 to 230 KB as a PNG against about 2 KB as SVG. White caption text over the text zone is contrast-checked at build time (minimum 4.5:1, lowest actual 4.66:1; see the table). It still works under a dark scrim. Pick the glyph by `venue_type`, fall back to `other`, and label the card "Sample" when the place is demo content (rule 4 of CONTRIBUTING: the art itself is not a photo of the place and must not be passed off as one).

`venue-art.json` (shape): `{ version, aspect, width, height, viewBox, textZone: { top, bottom }, order: [ids], types: { <id>: { id, category, categoryColour, icon, glyph, pattern, accent, light: { from, to, glyph, captionUnder, captionContrast, svg }, dark: { ... } } } }`. `icon` is the lucide-style name stored in `venue_types.icon`, for places the app draws its own small icon.

![Venue art, light](../../brand/review/venue-art-light.png)
![Venue art, dark](../../brand/review/venue-art-dark.png)

<!-- GENERATED:venue:start -->
| Type | Category | V1004 icon | Pattern | Light gradient | Caption contrast light / dark |
|---|---|---|---|---|---|
| `restaurant` | food-cafes | `utensils` | scallops | `#F59E0B` to `#9A3412` | 6.04:1 / 13.11:1 |
| `cafe` | food-cafes | `coffee` | dots | `#D6893A` to `#5A3416` | 11.27:1 / 15.77:1 |
| `bar` | nightlife | `wine` | lines | `#40408A` to `#171A2C` | 17.21:1 / 17.76:1 |
| `pub` | nightlife | `beer` | dots | `#6A4A30` to `#1B1713` | 15.57:1 / 17.02:1 |
| `brewery` | nightlife | `beer` | chevrons | `#8F6A22` to `#231A0B` | 12.51:1 / 15.73:1 |
| `nightclub` | nightlife | `music` | rays | `#8D75FF` to `#1D1840` | 16.49:1 / 17.49:1 |
| `fast_food` | food-cafes | `sandwich` | plus | `#F97316` to `#991B1B` | 8.98:1 / 15.26:1 |
| `street_food` | food-cafes | `soup` | confetti | `#E8A317` to `#7C3F0B` | 6.43:1 / 13.27:1 |
| `dessert` | food-cafes | `ice-cream-cone` | dots | `#F472B6` to `#9D174D` | 8.7:1 / 15.11:1 |
| `food_court` | food-cafes | `utensils-crossed` | grid | `#F4B42C` to `#A34508` | 4.66:1 / 11.92:1 |
| `park` | free-activities | `trees` | dots | `#43A047` to `#14532D` | 9.62:1 / 14.98:1 |
| `garden` | free-activities | `flower-2` | scallops | `#84CC16` to `#3F6212` | 5.61:1 / 12.69:1 |
| `lake` | travel-outdoors | `waves` | waves | `#0EA5E9` to `#0C4A6E` | 9.91:1 / 15.1:1 |
| `beach` | travel-outdoors | `umbrella` | dots | `#14B8A6` to `#0F4C5C` | 10.12:1 / 15.08:1 |
| `viewpoint` | travel-outdoors | `mountain` | lines | `#36A0A8` to `#1D3557` | 8.49:1 / 14:1 |
| `trail` | travel-outdoors | `footprints` | chevrons | `#0E9F8E` to `#14532D` | 7.88:1 / 14.06:1 |
| `museum` | art-culture | `landmark` | grid | `#C93C9A` to `#4A1D6B` | 13.15:1 / 16.46:1 |
| `art_gallery` | art-culture | `frame` | dots | `#E054B8` to `#6B1F5E` | 11.08:1 / 15.81:1 |
| `theatre` | art-culture | `drama` | rays | `#C0224F` to `#3F0A1E` | 13.78:1 / 16.78:1 |
| `cinema` | art-culture | `clapperboard` | squares | `#A83CC9` to `#1E1B4B` | 12.12:1 / 15.71:1 |
| `heritage` | art-culture | `castle` | scallops | `#C2551C` to `#4A1B09` | 14.79:1 / 17.07:1 |
| `market` | free-activities | `shopping-basket` | stripes | `#9BB81A` to `#46550E` | 8.54:1 / 14.4:1 |
| `mall` | free-activities | `shopping-bag` | plus | `#5E9E12` to `#1F3A0A` | 9.66:1 / 14.85:1 |
| `bowling` | sports-fitness | `target` | dots | `#22A06B` to `#0B3B2E` | 8.78:1 / 14.38:1 |
| `arcade` | sports-fitness | `gamepad-2` | grid | `#7C5CFF` to `#1E1B4B` | 15.98:1 / 17.3:1 |
| `sports_venue` | sports-fitness | `trophy` | chevrons | `#2FAE6F` to `#14532D` | 9.61:1 / 14.99:1 |
| `amusement` | travel-outdoors | `ferris-wheel` | confetti | `#14B8A6` to `#5B21B6` | 8.27:1 / 14.13:1 |
| `bookstore` | networking | `book-open` | lines | `#6366F1` to `#272A6B` | 9.93:1 / 14.83:1 |
| `coworking` | tech-startups | `laptop` | grid | `#3B82F6` to `#1E3A8A` | 11.01:1 / 15.57:1 |
| `activity_centre` | workshops | `palette` | confetti | `#C2610C` to `#4A2106` | 13.97:1 / 16.85:1 |
| `other` | (none) | `map-pin` | dots | `#4A4F78` to `#171A2C` | 15.05:1 / 16.7:1 |
<!-- GENERATED:venue:end -->

## 8. Empty-state illustrations

Nine calm illustrations, each in a light and a dark theme, 320 x 240 viewBox, all under 8 KB (each is about 1 to 2 KB; the budget is enforced by the build and by `npm run verify`): `no-events`, `no-plans`, `no-communities`, `no-activity`, `no-results`, `offline`, `error`, `nobody-going` ("be the first"), `sign-in-required`.

They share one composition: a soft disc, the brand ring with its lime spark, and a flat object drawn with a 4 px midnight (or ivory) outline. Colours come from the theme tokens (`surfaceSunken`/`surface`, `surfaceRaised`, `text`, `borderStrong`, lime, violet), so light and dark match the app. Violet appears at most once. They are decorative: mark them `aria-hidden` and let the screen carry the localised sentence ("what will appear and what to do") and the primary action (UX-BAR 3.13). Place them on `background` (on a `surface` card the dark disc fades into the card and only the ring remains, which still reads).

![Empty states, light](../../brand/review/empty-states-light.png)
![Empty states, dark](../../brand/review/empty-states-dark.png)

## 9. Integration recipes

Copy files from `brand/dist`; never edit them by hand (change `brand/src` and rebuild).

**Expo (`apps/mobile`)**: verify the key names against the installed SDK.

```jsonc
{
  "expo": {
    "icon": "./assets/brand/icon.png",
    "android": {
      "adaptiveIcon": {
        "foregroundImage": "./assets/brand/adaptive-icon-foreground.png",
        "backgroundColor": "#171A2C",
        "monochromeImage": "./assets/brand/adaptive-icon-monochrome.png"
      }
    },
    "plugins": [
      ["expo-splash-screen", { "image": "./assets/brand/splash-icon-on-ivory.png", "imageWidth": 240, "backgroundColor": "#F4F1EA",
        "dark": { "image": "./assets/brand/splash-icon-on-midnight.png", "backgroundColor": "#171A2C" } }],
      ["expo-notifications", { "icon": "./assets/brand/notification-icon.png", "color": "#171A2C" }]
    ]
  }
}
```

**Web (`apps/web`)**

```html
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#F4F1EA">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#171A2C">
<meta property="og:image" content="https://<host>/og-default-ivory-1200x630.png">
```

Web manifest icons: `icon-192.png`, `icon-512.png` (purpose `any`) and `icon-maskable-512.png` (purpose `maskable`). Use `irl-around-horizontal-light-bg.svg` / `-dark-bg.svg` in the header and switch with the theme (or inline the SVG).

**Venue art in code**: import `venue-art.json`, look up `types[venueType] ?? types.other`, render `light` or `dark` `svg` by theme at the card's 4:3 box, put the caption in the bottom `textZone`.

## 10. Every exported file

<!-- GENERATED:files:start -->
Every file below is produced by `npm run build` in `brand/` (166 files plus `manifest.json`). Paths are relative to `brand/dist/`.

#### Logos (46 files)

<details><summary>Show all 46 files</summary>

| File | Size | Weight | Use |
|---|---|---|---|
| `logo/layers/irl-symbol-friend-dark-bg.svg` | 120 x 120 | 237 B | Symbol layer "friend" on the shared 120 grid, for animation (splash, loaders), on midnight and other dark backgrounds (rose pin, ivory text). |
| `logo/layers/irl-symbol-friend-light-bg.svg` | 120 x 120 | 237 B | Symbol layer "friend" on the shared 120 grid, for animation (splash, loaders), on ivory, white and other light backgrounds (rose pin, midnight text). |
| `logo/layers/irl-symbol-pin-dark-bg.svg` | 120 x 120 | 427 B | Symbol layer "pin" on the shared 120 grid, for animation (splash, loaders), on midnight and other dark backgrounds (rose pin, ivory text). |
| `logo/layers/irl-symbol-pin-light-bg.svg` | 120 x 120 | 427 B | Symbol layer "pin" on the shared 120 grid, for animation (splash, loaders), on ivory, white and other light backgrounds (rose pin, midnight text). |
| `logo/layers/irl-symbol-you-dark-bg.svg` | 120 x 120 | 234 B | Symbol layer "you" on the shared 120 grid, for animation (splash, loaders), on midnight and other dark backgrounds (rose pin, ivory text). |
| `logo/layers/irl-symbol-you-light-bg.svg` | 120 x 120 | 234 B | Symbol layer "you" on the shared 120 grid, for animation (splash, loaders), on ivory, white and other light backgrounds (rose pin, midnight text). |
| `logo/png/irl-around-horizontal-dark-bg.png` | 1600 x 378, alpha | 19 KB | Primary horizontal logo, transparent PNG, on midnight and other dark backgrounds (rose pin, ivory text). |
| `logo/png/irl-around-horizontal-light-bg.png` | 1600 x 378, alpha | 19 KB | Primary horizontal logo, transparent PNG, on ivory, white and other light backgrounds (rose pin, midnight text). |
| `logo/png/irl-around-horizontal-mono-midnight.png` | 1600 x 378, alpha | 18 KB | Primary horizontal logo, transparent PNG, one colour (midnight), for print, stamps, emboss and single colour placements. |
| `logo/png/irl-around-horizontal-mono-white.png` | 1600 x 378, alpha | 16 KB | Primary horizontal logo, transparent PNG, one colour (white), for photography, video and single colour placements. |
| `logo/png/irl-around-stacked-dark-bg.png` | 1200 x 1158, alpha | 29 KB | Stacked logo, transparent PNG, on midnight and other dark backgrounds (rose pin, ivory text). |
| `logo/png/irl-around-stacked-light-bg.png` | 1200 x 1158, alpha | 29 KB | Stacked logo, transparent PNG, on ivory, white and other light backgrounds (rose pin, midnight text). |
| `logo/png/irl-around-stacked-mono-midnight.png` | 1200 x 1158, alpha | 28 KB | Stacked logo, transparent PNG, one colour (midnight), for print, stamps, emboss and single colour placements. |
| `logo/png/irl-around-stacked-mono-white.png` | 1200 x 1158, alpha | 25 KB | Stacked logo, transparent PNG, one colour (white), for photography, video and single colour placements. |
| `logo/png/irl-symbol-dark-bg.png` | 1024 x 1024, alpha | 20 KB | Symbol alone, transparent PNG 1024, on midnight and other dark backgrounds (rose pin, ivory text). |
| `logo/png/irl-symbol-light-bg.png` | 1024 x 1024, alpha | 20 KB | Symbol alone, transparent PNG 1024, on ivory, white and other light backgrounds (rose pin, midnight text). |
| `logo/png/irl-symbol-mono-midnight.png` | 1024 x 1024, alpha | 20 KB | Symbol alone, transparent PNG 1024, one colour (midnight), for print, stamps, emboss and single colour placements. |
| `logo/png/irl-symbol-mono-white.png` | 1024 x 1024, alpha | 17 KB | Symbol alone, transparent PNG 1024, one colour (white), for photography, video and single colour placements. |
| `logo/png/irl-symbol-small-dark-bg.png` | 256 x 256, alpha | 3.8 KB | Symbol, small optical cut, transparent PNG 256, on midnight and other dark backgrounds (rose pin, ivory text). |
| `logo/png/irl-symbol-small-light-bg.png` | 256 x 256, alpha | 3.8 KB | Symbol, small optical cut, transparent PNG 256, on ivory, white and other light backgrounds (rose pin, midnight text). |
| `logo/png/irl-symbol-small-mono-midnight.png` | 256 x 256, alpha | 3.5 KB | Symbol, small optical cut, transparent PNG 256, one colour (midnight), for print, stamps, emboss and single colour placements. |
| `logo/png/irl-symbol-small-mono-white.png` | 256 x 256, alpha | 3.2 KB | Symbol, small optical cut, transparent PNG 256, one colour (white), for photography, video and single colour placements. |
| `logo/png/irl-wordmark-dark-bg.png` | 800 x 420, alpha | 7.5 KB | Compact "IRL" wordmark, transparent PNG, on midnight and other dark backgrounds (rose pin, ivory text). |
| `logo/png/irl-wordmark-light-bg.png` | 800 x 420, alpha | 7.6 KB | Compact "IRL" wordmark, transparent PNG, on ivory, white and other light backgrounds (rose pin, midnight text). |
| `logo/png/irl-wordmark-mono-midnight.png` | 800 x 420, alpha | 7.6 KB | Compact "IRL" wordmark, transparent PNG, one colour (midnight), for print, stamps, emboss and single colour placements. |
| `logo/png/irl-wordmark-mono-white.png` | 800 x 420, alpha | 6.9 KB | Compact "IRL" wordmark, transparent PNG, one colour (white), for photography, video and single colour placements. |
| `logo/svg/irl-around-horizontal-dark-bg.svg` | 846.98 x 200 | 4.3 KB | Primary horizontal logo, on midnight and other dark backgrounds (rose pin, ivory text). Tight artwork bounds, add clear space in layout. |
| `logo/svg/irl-around-horizontal-light-bg.svg` | 846.98 x 200 | 4.3 KB | Primary horizontal logo, on ivory, white and other light backgrounds (rose pin, midnight text). Tight artwork bounds, add clear space in layout. |
| `logo/svg/irl-around-horizontal-mono-midnight.svg` | 846.98 x 200 | 4.3 KB | Primary horizontal logo, one colour (midnight), for print, stamps, emboss and single colour placements. Tight artwork bounds, add clear space in layout. |
| `logo/svg/irl-around-horizontal-mono-white.svg` | 846.98 x 200 | 4.3 KB | Primary horizontal logo, one colour (white), for photography, video and single colour placements. Tight artwork bounds, add clear space in layout. |
| `logo/svg/irl-around-stacked-dark-bg.svg` | 293.49 x 283.2 | 4.4 KB | Stacked logo (symbol above name), on midnight and other dark backgrounds (rose pin, ivory text). |
| `logo/svg/irl-around-stacked-light-bg.svg` | 293.49 x 283.2 | 4.4 KB | Stacked logo (symbol above name), on ivory, white and other light backgrounds (rose pin, midnight text). |
| `logo/svg/irl-around-stacked-mono-midnight.svg` | 293.49 x 283.2 | 4.4 KB | Stacked logo (symbol above name), one colour (midnight), for print, stamps, emboss and single colour placements. |
| `logo/svg/irl-around-stacked-mono-white.svg` | 293.49 x 283.2 | 4.4 KB | Stacked logo (symbol above name), one colour (white), for photography, video and single colour placements. |
| `logo/svg/irl-symbol-dark-bg.svg` | 480 x 480 | 701 B | Symbol alone (the friends pin), on midnight and other dark backgrounds (rose pin, ivory text). Square, tight artwork bounds. |
| `logo/svg/irl-symbol-light-bg.svg` | 480 x 480 | 701 B | Symbol alone (the friends pin), on ivory, white and other light backgrounds (rose pin, midnight text). Square, tight artwork bounds. |
| `logo/svg/irl-symbol-mono-midnight.svg` | 480 x 480 | 695 B | Symbol alone (the friends pin), one colour (midnight), for print, stamps, emboss and single colour placements. Square, tight artwork bounds. |
| `logo/svg/irl-symbol-mono-white.svg` | 480 x 480 | 695 B | Symbol alone (the friends pin), one colour (white), for photography, video and single colour placements. Square, tight artwork bounds. |
| `logo/svg/irl-symbol-small-dark-bg.svg` | 480 x 480 | 612 B | Symbol, small optical cut (bigger friends) for sizes of 16 to 48 px, on midnight and other dark backgrounds (rose pin, ivory text). |
| `logo/svg/irl-symbol-small-light-bg.svg` | 480 x 480 | 612 B | Symbol, small optical cut (bigger friends) for sizes of 16 to 48 px, on ivory, white and other light backgrounds (rose pin, midnight text). |
| `logo/svg/irl-symbol-small-mono-midnight.svg` | 480 x 480 | 606 B | Symbol, small optical cut (bigger friends) for sizes of 16 to 48 px, one colour (midnight), for print, stamps, emboss and single colour placements. |
| `logo/svg/irl-symbol-small-mono-white.svg` | 480 x 480 | 606 B | Symbol, small optical cut (bigger friends) for sizes of 16 to 48 px, one colour (white), for photography, video and single colour placements. |
| `logo/svg/irl-wordmark-dark-bg.svg` | 274.4 x 144 | 746 B | Compact "IRL" wordmark for tight horizontal spaces (headers under 120 px wide), on midnight and other dark backgrounds (rose pin, ivory text). |
| `logo/svg/irl-wordmark-light-bg.svg` | 274.4 x 144 | 746 B | Compact "IRL" wordmark for tight horizontal spaces (headers under 120 px wide), on ivory, white and other light backgrounds (rose pin, midnight text). |
| `logo/svg/irl-wordmark-mono-midnight.svg` | 274.4 x 144 | 746 B | Compact "IRL" wordmark for tight horizontal spaces (headers under 120 px wide), one colour (midnight), for print, stamps, emboss and single colour placements. |
| `logo/svg/irl-wordmark-mono-white.svg` | 274.4 x 144 | 746 B | Compact "IRL" wordmark for tight horizontal spaces (headers under 120 px wide), one colour (white), for photography, video and single colour placements. |

</details>

#### App icons (3 files)

| File | Size | Weight | Use |
|---|---|---|---|
| `app/app-icon.svg` | 1024 x 1024 | 897 B | Vector master of the app icon (full bleed coral to rose), for re-exports at other sizes. |
| `app/ios-app-icon-1024.png` | 1024 x 1024, opaque | 32 KB | iOS App Store / Expo `icon`: opaque RGB (no alpha), full bleed, no pre-rounded corners (iOS rounds it). |
| `app/play-store-icon-512.png` | 512 x 512, opaque | 13 KB | Google Play listing icon 512 x 512, opaque, full bleed (Play applies the corner mask). |

#### Android (7 files)

| File | Size | Weight | Use |
|---|---|---|---|
| `android/adaptive-background-432.png` | 432 x 432, opaque | 4.6 KB | Android adaptive icon background layer 432 x 432, opaque coral to rose field. |
| `android/adaptive-background.svg` | 108 x 108 | 410 B | Vector source of the adaptive background (108 x 108 dp viewBox). |
| `android/adaptive-foreground-432.png` | 432 x 432, alpha | 4.1 KB | Android adaptive icon foreground, 432 x 432 on the 108 dp grid, symbol inside the 66 dp safe circle, transparent. |
| `android/adaptive-foreground.svg` | 108 x 108 | 730 B | Vector source of the adaptive foreground (108 x 108 dp viewBox). |
| `android/adaptive-monochrome-432.png` | 432 x 432, alpha | 3.4 KB | Android 13+ themed icon layer 432 x 432: single colour on transparent (the system tints it from the alpha channel). |
| `android/adaptive-monochrome.svg` | 108 x 108 | 736 B | Vector source of the monochrome layer (108 x 108 dp viewBox). |
| `android/notification-icon-96.png` | 96 x 96, alpha | 1.0 KB | Android small notification icon 96 x 96: white on transparent (alpha only, the system colours it). Uses the small optical cut. |

#### Expo asset set (same artwork at the sizes Expo asks for) (5 files)

| File | Size | Weight | Use |
|---|---|---|---|
| `expo/adaptive-icon-background.png` | 1024 x 1024, opaque | 22 KB | Expo `android.adaptiveIcon.backgroundImage` (1024 x 1024). Or use backgroundColor #FF8A4C. |
| `expo/adaptive-icon-foreground.png` | 1024 x 1024, alpha | 13 KB | Expo `android.adaptiveIcon.foregroundImage` (1024 x 1024, same 108 dp grid, transparent). |
| `expo/adaptive-icon-monochrome.png` | 1024 x 1024, alpha | 12 KB | Expo `android.adaptiveIcon.monochromeImage` (1024 x 1024, single colour on transparent). |
| `expo/icon.png` | 1024 x 1024, opaque | 32 KB | Expo `icon` (1024, opaque). Identical to app/ios-app-icon-1024.png. |
| `expo/notification-icon.png` | 96 x 96, alpha | 1.0 KB | Expo `expo-notifications` plugin `icon`: 96 x 96 white on transparent (small optical cut). |

#### Web (9 files)

| File | Size | Weight | Use |
|---|---|---|---|
| `web/apple-touch-icon-180.png` | 180 x 180, opaque | 4.0 KB | apple-touch-icon 180 x 180, opaque full bleed (iOS rounds it). |
| `web/favicon-16.png` | 16 x 16, alpha | 572 B | Favicon 16 x 16. |
| `web/favicon-32.png` | 32 x 32, alpha | 1.1 KB | Favicon 32 x 32. |
| `web/favicon-48.png` | 48 x 48, alpha | 1.6 KB | Favicon 48 x 48. |
| `web/favicon.ico` | 16/32/48 px | 3.3 KB | favicon.ico with 16, 32 and 48 px images (PNG-compressed). |
| `web/favicon.svg` | 64 x 64 | 892 B | Favicon (SVG): rounded coral to rose tile with the small optical cut of the symbol; reads on light and dark browser chrome. |
| `web/icon-192.png` | 192 x 192, alpha | 5.2 KB | PWA / Android Chrome icon 192 x 192 (purpose "any", rounded tile). |
| `web/icon-512.png` | 512 x 512, alpha | 16 KB | PWA icon 512 x 512 (purpose "any", rounded tile). |
| `web/icon-maskable-512.png` | 512 x 512, opaque | 13 KB | PWA maskable icon 512 x 512 (purpose "maskable"): full bleed, symbol inside the 80 percent safe circle. |

#### Splash (4 files)

| File | Size | Weight | Use |
|---|---|---|---|
| `splash/splash-icon-on-ivory.png` | 1024 x 1024, alpha | 13 KB | Expo splash `image` for the ivory (light) splash (backgroundColor #F4F1EA): transparent 1024 x 1024, rose pin with white friends. |
| `splash/splash-icon-on-midnight.png` | 1024 x 1024, alpha | 13 KB | Expo splash `image` for the midnight splash (backgroundColor #171A2C): transparent 1024 x 1024, rose pin with white friends. |
| `splash/splash-preview-ivory-1284x2778.png` | 1284 x 2778, opaque | 19 KB | Full-screen preview of the ivory splash for design review; not an app asset. |
| `splash/splash-preview-midnight-1284x2778.png` | 1284 x 2778, opaque | 19 KB | Full-screen preview of the midnight splash (iPhone 14 Pro Max size) for design review; not an app asset. |

#### Social, store and share images (11 files)

| File | Size | Weight | Use |
|---|---|---|---|
| `social/avatar-400.png` | 400 x 400, opaque | 9.4 KB | Profile picture 400 x 400 for circular crops (X, Facebook, YouTube, Google, GitHub): symbol inside the central circle. |
| `social/instagram-avatar-320.png` | 320 x 320, opaque | 7.1 KB | Instagram profile picture 320 x 320 (circular crop), symbol inside the central circle. |
| `social/instagram-story-template-ivory-1080x1920.png` | 1080 x 1920, opaque | 57 KB | Instagram story template 1080 x 1920 (ivory): lock-up and tagline only inside the safe area, add your own sticker or text on top. No event content. |
| `social/instagram-story-template-midnight-1080x1920.png` | 1080 x 1920, opaque | 94 KB | Instagram story template 1080 x 1920 (midnight): lock-up and tagline only inside the safe area, add your own sticker or text on top. No event content. |
| `social/linkedin-avatar-400.png` | 400 x 400, opaque | 9.3 KB | LinkedIn company logo 400 x 400 (square / lightly rounded crop): symbol fills 70 percent. |
| `social/linkedin-banner-1584x396.png` | 1584 x 396, opaque | 27 KB | LinkedIn company banner 1584 x 396 (ivory). Content sits right of the logo overlap area. |
| `social/og-default-ivory-1200x630.png` | 1200 x 630, opaque | 39 KB | Open Graph / link preview default 1200 x 630 (ivory background, tagline). Use as og:image and twitter:image when a page has no event cover. |
| `social/og-default-ivory.svg` | 1200 x 630 | 26 KB | Vector master of the ivory Open Graph image. |
| `social/og-default-midnight-1200x630.png` | 1200 x 630, opaque | 49 KB | Open Graph / link preview default 1200 x 630 (midnight background, tagline). Use as og:image and twitter:image when a page has no event cover. |
| `social/play-feature-graphic-1024x500.png` | 1024 x 500, opaque | 40 KB | Google Play feature graphic 1024 x 500 (midnight, ring and tagline; nothing important near the edges). |
| `social/x-header-1500x500.png` | 1500 x 500, opaque | 42 KB | X (Twitter) header 1500 x 500. Content sits right of centre so the profile photo does not cover it. |

#### Venue art kit (63 files)

<details><summary>Show all 63 files</summary>

| File | Size | Weight | Use |
|---|---|---|---|
| `venue-art/activity_centre-dark.svg` | 800 x 600 | 2.3 KB | Venue art card, 4:3, dark variant, for a activity centre with no photo. |
| `venue-art/activity_centre.svg` | 800 x 600 | 2.3 KB | Venue art card, 4:3, light variant, for a activity centre with no photo. |
| `venue-art/amusement-dark.svg` | 800 x 600 | 2.6 KB | Venue art card, 4:3, dark variant, for a amusement with no photo. |
| `venue-art/amusement.svg` | 800 x 600 | 2.6 KB | Venue art card, 4:3, light variant, for a amusement with no photo. |
| `venue-art/arcade-dark.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, dark variant, for a arcade with no photo. |
| `venue-art/arcade.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, light variant, for a arcade with no photo. |
| `venue-art/art_gallery-dark.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, dark variant, for a art gallery with no photo. |
| `venue-art/art_gallery.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, light variant, for a art gallery with no photo. |
| `venue-art/bar-dark.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, dark variant, for a bar with no photo. |
| `venue-art/bar.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, light variant, for a bar with no photo. |
| `venue-art/beach-dark.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, dark variant, for a beach with no photo. |
| `venue-art/beach.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, light variant, for a beach with no photo. |
| `venue-art/bookstore-dark.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, dark variant, for a bookstore with no photo. |
| `venue-art/bookstore.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, light variant, for a bookstore with no photo. |
| `venue-art/bowling-dark.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, dark variant, for a bowling with no photo. |
| `venue-art/bowling.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, light variant, for a bowling with no photo. |
| `venue-art/brewery-dark.svg` | 800 x 600 | 2.2 KB | Venue art card, 4:3, dark variant, for a brewery with no photo. |
| `venue-art/brewery.svg` | 800 x 600 | 2.2 KB | Venue art card, 4:3, light variant, for a brewery with no photo. |
| `venue-art/cafe-dark.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, dark variant, for a cafe with no photo. |
| `venue-art/cafe.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, light variant, for a cafe with no photo. |
| `venue-art/cinema-dark.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, dark variant, for a cinema with no photo. |
| `venue-art/cinema.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, light variant, for a cinema with no photo. |
| `venue-art/coworking-dark.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, dark variant, for a coworking with no photo. |
| `venue-art/coworking.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, light variant, for a coworking with no photo. |
| `venue-art/dessert-dark.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, dark variant, for a dessert with no photo. |
| `venue-art/dessert.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, light variant, for a dessert with no photo. |
| `venue-art/fast_food-dark.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, dark variant, for a fast food with no photo. |
| `venue-art/fast_food.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, light variant, for a fast food with no photo. |
| `venue-art/food_court-dark.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, dark variant, for a food court with no photo. |
| `venue-art/food_court.svg` | 800 x 600 | 2.2 KB | Venue art card, 4:3, light variant, for a food court with no photo. |
| `venue-art/garden-dark.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, dark variant, for a garden with no photo. |
| `venue-art/garden.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, light variant, for a garden with no photo. |
| `venue-art/heritage-dark.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, dark variant, for a heritage with no photo. |
| `venue-art/heritage.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, light variant, for a heritage with no photo. |
| `venue-art/lake-dark.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, dark variant, for a lake with no photo. |
| `venue-art/lake.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, light variant, for a lake with no photo. |
| `venue-art/mall-dark.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, dark variant, for a mall with no photo. |
| `venue-art/mall.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, light variant, for a mall with no photo. |
| `venue-art/market-dark.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, dark variant, for a market with no photo. |
| `venue-art/market.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, light variant, for a market with no photo. |
| `venue-art/museum-dark.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, dark variant, for a museum with no photo. |
| `venue-art/museum.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, light variant, for a museum with no photo. |
| `venue-art/nightclub-dark.svg` | 800 x 600 | 2.6 KB | Venue art card, 4:3, dark variant, for a nightclub with no photo. |
| `venue-art/nightclub.svg` | 800 x 600 | 2.6 KB | Venue art card, 4:3, light variant, for a nightclub with no photo. |
| `venue-art/other-dark.svg` | 800 x 600 | 1.8 KB | Venue art card, 4:3, dark variant, for a other with no photo. |
| `venue-art/other.svg` | 800 x 600 | 1.8 KB | Venue art card, 4:3, light variant, for a other with no photo. |
| `venue-art/park-dark.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, dark variant, for a park with no photo. |
| `venue-art/park.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, light variant, for a park with no photo. |
| `venue-art/pub-dark.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, dark variant, for a pub with no photo. |
| `venue-art/pub.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, light variant, for a pub with no photo. |
| `venue-art/restaurant-dark.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, dark variant, for a restaurant with no photo. |
| `venue-art/restaurant.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, light variant, for a restaurant with no photo. |
| `venue-art/sports_venue-dark.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, dark variant, for a sports venue with no photo. |
| `venue-art/sports_venue.svg` | 800 x 600 | 2.1 KB | Venue art card, 4:3, light variant, for a sports venue with no photo. |
| `venue-art/street_food-dark.svg` | 800 x 600 | 2.3 KB | Venue art card, 4:3, dark variant, for a street food with no photo. |
| `venue-art/street_food.svg` | 800 x 600 | 2.3 KB | Venue art card, 4:3, light variant, for a street food with no photo. |
| `venue-art/theatre-dark.svg` | 800 x 600 | 2.6 KB | Venue art card, 4:3, dark variant, for a theatre with no photo. |
| `venue-art/theatre.svg` | 800 x 600 | 2.6 KB | Venue art card, 4:3, light variant, for a theatre with no photo. |
| `venue-art/trail-dark.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, dark variant, for a trail with no photo. |
| `venue-art/trail.svg` | 800 x 600 | 2.0 KB | Venue art card, 4:3, light variant, for a trail with no photo. |
| `venue-art/venue-art.json` |  | 21 KB | Venue art index: per venue type the category, V1004 icon name, gradient and glyph colours (light and dark), caption contrast and file names. |
| `venue-art/viewpoint-dark.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, dark variant, for a viewpoint with no photo. |
| `venue-art/viewpoint.svg` | 800 x 600 | 1.9 KB | Venue art card, 4:3, light variant, for a viewpoint with no photo. |

</details>

#### Empty-state illustrations (18 files)

| File | Size | Weight | Use |
|---|---|---|---|
| `empty-states/error-dark.svg` | 320 x 240 | 885 B | Empty-state illustration, dark theme. Something went wrong: the ring is there, a spark slipped off it. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/error.svg` | 320 x 240 | 885 B | Empty-state illustration, light theme. Something went wrong: the ring is there, a spark slipped off it. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/no-activity-dark.svg` | 320 x 240 | 1021 B | Empty-state illustration, dark theme. No activity yet: a quiet bell. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/no-activity.svg` | 320 x 240 | 1021 B | Empty-state illustration, light theme. No activity yet: a quiet bell. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/no-communities-dark.svg` | 320 x 240 | 1.1 KB | Empty-state illustration, dark theme. No communities yet: three people and a way to add one more. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/no-communities.svg` | 320 x 240 | 1.1 KB | Empty-state illustration, light theme. No communities yet: three people and a way to add one more. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/no-events-dark.svg` | 320 x 240 | 1.6 KB | Empty-state illustration, dark theme. No events yet: a calendar with one open day. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/no-events.svg` | 320 x 240 | 1.6 KB | Empty-state illustration, light theme. No events yet: a calendar with one open day. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/no-plans-dark.svg` | 320 x 240 | 1.1 KB | Empty-state illustration, dark theme. No plans yet: a route to a place worth going. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/no-plans.svg` | 320 x 240 | 1.1 KB | Empty-state illustration, light theme. No plans yet: a route to a place worth going. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/no-results-dark.svg` | 320 x 240 | 1.0 KB | Empty-state illustration, dark theme. No search results: a magnifier over an empty list. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/no-results.svg` | 320 x 240 | 1.0 KB | Empty-state illustration, light theme. No search results: a magnifier over an empty list. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/nobody-going-dark.svg` | 320 x 240 | 1.2 KB | Empty-state illustration, dark theme. Nobody is going yet: be the first. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/nobody-going.svg` | 320 x 240 | 1.2 KB | Empty-state illustration, light theme. Nobody is going yet: be the first. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/offline-dark.svg` | 320 x 240 | 963 B | Empty-state illustration, dark theme. Offline: a cloud with the connection cut. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/offline.svg` | 320 x 240 | 963 B | Empty-state illustration, light theme. Offline: a cloud with the connection cut. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/sign-in-required-dark.svg` | 320 x 240 | 870 B | Empty-state illustration, dark theme. Sign-in required: a lock with a lime keyhole. Decorative (aria-hidden): the screen carries the localised sentence and the action. |
| `empty-states/sign-in-required.svg` | 320 x 240 | 870 B | Empty-state illustration, light theme. Sign-in required: a lock with a lime keyhole. Decorative (aria-hidden): the screen carries the localised sentence and the action. |

#### Index

| File | Use |
|---|---|
| `manifest.json` | Machine-readable list of every file above (path, bytes, size, use), written by the build and checked by `npm run verify`. |
<!-- GENERATED:files:end -->

## 11. Build, verify, extend

```powershell
cd brand
npm install                # once (@resvg/resvg-js, fontkit)
npm run tokens             # mirror packages/shared/src/tokens.ts into tokens.json (after the lead changes colours)
npm run build              # check tokens, then regenerate all of dist/ (about 20 s)
npm run verify             # files, dimensions, alpha, safe zones, SVG hygiene, V1004 cross-check, contrast
npm run review             # contact sheets into brand/review/ to LOOK at the result
npm run docs-art           # clear space and misuse diagrams into brand/docs/
npm run docs               # regenerate the generated blocks of this file
npm run explore            # re-render the logo explorations
```

* `npm run check:tokens` (also the first step of build and verify) fails when `brand/tokens.json` differs from `tokens.ts`, or a hand-authored SVG in `src/` uses a hex colour that is not a token.
* **A new venue type:** add its glyph to `src/venue-icons.svg` (96 unit grid, `#FFFFFF` primary, `#FFFFFF` at half opacity secondary), its row to `src/venue-art.json` (colours, pattern, accent), and its id to the list in `verify.mjs`; `npm run build` refuses a caption contrast under 4.5:1.
* **A new empty state:** add `src/empty-states/<name>.svg` using the colour placeholders (`@disc@`, `@paper@`, `@ink@`, `@line@`, `@lime@`, `@violet@`, `@soft@`, `@mute@`) and list it in `generators/empty-states.mjs` and `verify.mjs`.
* `dist/` is generated but committed (it is the hand-off point; `brand/.gitignore` re-includes it).
* The synthetic "busy photograph" used to test the logo is generated by `lib/photo.mjs`; it is not licensed imagery.

## 12. What cannot be verified without a real device

Verified here by rendering with resvg and looking at the PNGs: the lock-ups on four backgrounds, the app icon at 48 px, the favicon at 16 px, the adaptive icon under four masks I draw myself, the themed monochrome layer, the Play feature graphic, the OG images, contact sheets of the venue art and empty states. Not verifiable here:

* how each Android launcher (Pixel, Samsung One UI, Xiaomi, OnePlus) actually masks and scales the adaptive icon, and the real themed-icon tint;
* the Android 12+ splash behaviour and the exact size of `imageWidth` on screen;
* iOS rounding, and the iOS 18 dark and tinted icon variants (only the standard light icon is supplied; a dark and a tinted pair can be added later);
* how real browsers render the favicon on their tab strip, and how X, LinkedIn, Instagram and Google Play crop their images (the safe areas follow the published guidelines but were not tested in the platforms);
* whether react-native-svg and expo-image render the venue-art gradients, patterns and glyphs identically to resvg on-device (they use only basic SVG features, but it must be seen once on a phone);
* print colour (no CMYK or Pantone values are defined).
