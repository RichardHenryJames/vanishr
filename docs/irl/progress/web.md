# Web stream progress (`apps/web`)

Owner: web engineer. Updated after every step; read top to bottom to continue if interrupted.

## Status

| Step | State |
|---|---|
| 1 Scaffold (Next 16.5, React 19, TS strict, Tailwind v4, Vitest, Playwright, ESLint) | in progress |
| 2 Design system + cards + `/_design` | not started |
| 3 App shell + routes | not started |
| 4 Auth/session BFF, onboarding, settings | not started |
| 5 Data layer, i18n, city, near-me, analytics | not started |
| 6 SEO, app links, OG, offline | not started |
| 7 Tests, screenshots, Lighthouse | not started |
| 8 Docker proof | not started |
| 9 Docs | not started |

## Decisions

* Next.js 16.5.3 (App Router, Turbopack), React 19.3, TypeScript 5.9 strict (eslint-config-next does not accept TS 7 yet), Tailwind CSS v4 mapped to the CSS variables from `@irl/shared` `cssVariables()`.
* Fonts self-hosted from `src/fonts` (Manrope variable woff2, Noto Sans Devanagari variable woff2 as the Hindi companion because Manrope has no Devanagari). Both OFL, licences next to the files. No network at build time.
* Hosting target is Azure Container Apps (see README); `output: 'standalone'`.

## Gotchas

* `file:../../packages/shared` is a junction; `next.config.ts` sets `turbopack.root` and `outputFileTracingRoot` to the repository root so the linked package is bundled and traced.
