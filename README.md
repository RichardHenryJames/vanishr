# IRL Around

**Find your people. Discover your city. Make real plans.** A social discovery app for Indian cities (Bengaluru, Mumbai, Delhi NCR,
Hyderabad, Pune, Chennai, Kolkata, Ahmedabad, Ranchi; more can be added without code): events and places on a feed and a map,
"I'm going" and who else is going, Squad Plans with voting, communities and chat. The web app and server are live; the Android app is
in Play review. Status and next steps: [BUILD_PROGRESS.md](BUILD_PROGRESS.md).

| Part | Where |
|---|---|
| Platform API (Java 21, Spring, PostgreSQL + PostGIS) | [irl-api/](irl-api), contract in [docs/irl/API.md](docs/irl/API.md) |
| Server application (TLS, `/health`, hosts the API) | [relay/](relay), [infra/](infra) |
| Web app (Next.js) | [apps/web/](apps/web) |
| Mobile app (Expo, iOS and Android, over-the-air updates) | [apps/mobile/](apps/mobile) |
| Shared types, API client and design tokens | [packages/shared/](packages/shared) |
| Places, curated suggestions and photos | [data/](data), [docs/irl/CONTENT.md](docs/irl/CONTENT.md) |
| Brand assets | [brand/](brand), [docs/irl/BRAND.md](docs/irl/BRAND.md) |
| Architecture, plan, status | [ARCHITECTURE.md](ARCHITECTURE.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), [BUILD_PROGRESS.md](BUILD_PROGRESS.md) |
| Costs and Azure | [docs/irl/COSTS.md](docs/irl/COSTS.md), [docs/irl/AZURE.md](docs/irl/AZURE.md) |
| Legal drafts and store listings | [docs/irl/legal/](docs/irl/legal), [docs/irl/store/](docs/irl/store) |

## Previous app

This repository started as a private chat app (IRL: Random Chat Nearby, formerly Vanishr). Its server was retired on
1 January 2027. Its Android client ([android/](android) with [client-core/](client-core)) is kept for reference, and its documents in
[docs/](docs) and the README before that date (git history) describe it as it was.

## Old website

https://vanishr-download.vercel.app ([download/](download), static on the existing Vercel Hobby project) is still the developer website
that Play lists, and `download/app-ads.txt` verifies the AdMob ads in IRL Around, so keep it (or move that file) while Play points
there. It still offers the old app's APK, which no longer connects to a server; replace that with an IRL Around page.

For a website-only rebuild, [scripts/prepare-website.ps1](scripts/prepare-website.ps1) writes a separate `.tools/vercel-website-<version>`
stage; see the [manual deployment guide](docs/DEPLOYMENT-GUIDE.md) for Vercel production uploads. The shared
[renderer](scripts/render-website.ps1) reads public Google IDs from [download/site-settings.json](download/site-settings.json), never
credentials. Upload only the audited generated stage, not the templates or repository root. Website-only Google Analytics (property
`555211785`) loads only after consent.
