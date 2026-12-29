# IRL Around web (`apps/web`)

Server-rendered public pages (events, places, communities, city guides) and the signed-in app.
Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS v4, Motion, TanStack Query, MapLibre GL.

## Run

```powershell
cd apps\web
npm ci
copy .env.example .env.local      # then edit; every value is read at run time
npm run dev                       # http://localhost:3000, expects the API on NEXT_PUBLIC_API_URL
```

Without the Java API, `npm run mock-api` serves fixture data on port 4010 (set `NEXT_PUBLIC_API_URL=http://localhost:4010`).

| Command | Does |
|---|---|
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint |
| `npm test` | Vitest unit and component tests |
| `npm run build` then `npm start` | Production build |
| `npm run assets:sync` | Copy brand assets from `brand/dist` into `public/` |
| `npm run legal:sync` | Copy `docs/irl/legal/*.md` into `src/content/legal` |
| `npm run docker:build` | Container image (builds from the repository root) |

`predev` and `prebuild` copy the MapLibre worker to `public/vendor` (ignored by git).

## Layout

| Path | Contents |
|---|---|
| `src/app` | Routes. `(app)` uses the shell, `(public)` is for standalone pages, `api/session` is the sign-in BFF |
| `src/features/discovery` | Home, city, events, places, map, explore, search and legal screens |
| `src/features/social`, `src/features/admin` | Plans, communities, profiles, inbox, organiser and admin screens |
| `src/components` | Shared UI: shell, cards, motion kit, form controls |
| `src/lib` | API clients, session, SEO, sitemap, dates, app links |
| `src/i18n` | English and Hindi messages; every key exists in both (tested) |

`@irl/shared` (`packages/shared`) is linked with `file:`; it holds the API types, client, design tokens and formatting.

## Main URLs

| URL | Page |
|---|---|
| `/`, `/{city}` | Home and city landing (with a waitlist for cities not yet live) |
| `/explore`, `/search`, `/map` | Filtered lists, search with suggestions, clustered map. Filters live in the URL |
| `/{city}/events`, `/{city}/events/c/{category}`, `/{city}/events/{slug}` | Event list, category guide, event |
| `/{city}/places`, `/{city}/venues/{slug}` | Hangouts and place |
| `/collections/{id}` | Curated list (linked from the home feed) |
| `/calendar/events/{city}/{slug}` | `.ics` download |
| `/privacy`, `/terms`, `/community-guidelines`, `/child-safety`, `/delete-account`, `/support` | Legal and help |

## Sign-in and sessions

The browser never stores the refresh token. `/api/session/*` talks to the API and keeps it in an httpOnly cookie
(`irl_rt`, scoped to `/api/session`). A short-lived httpOnly access cookie (`irl_at`) lets server components render
signed-in pages; the browser keeps its own access token in memory only. A non-secret `irl_s` flag tells the client
whether to try a refresh. POSTs are checked against `NEXT_PUBLIC_SITE_URL` (origin check).

## SEO

- Canonical URLs use `NEXT_PUBLIC_SITE_URL`. Filtered, searched, sorted and thin pages are `noindex`.
- `/sitemap.xml` lists `static`, `landing` (city lists, place types, categories and curated lists with content) and the API's
  `cities`, `events`, `venues` and `communities` sitemaps.
- Events, places and breadcrumbs carry JSON-LD; sample (`demo`) data never does. Events and places have OG images.

## Maps

MapLibre GL with [OpenFreeMap](https://openfreemap.org) styles (no key). Override with `NEXT_PUBLIC_MAP_STYLE_URL`.
Keep the OpenFreeMap and OpenStreetMap attribution visible; opening hours from OpenStreetMap are labelled as such.

## Legal text

English sources are in `docs/irl/legal`; run `npm run legal:sync` after editing them, then update the Hindi copies in
`src/content/legal/hi` by hand (written naturally, not translated word for word).

## Deploy

`output: 'standalone'`; `Dockerfile` builds from the repository root so `packages/shared` is included. Health check:
`/healthz`. Set the variables in `.env.example` on the container; nothing is baked into the image.
