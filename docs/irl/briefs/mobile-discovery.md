# Brief: MOBILE DISCOVERY screens (wave 2, stream `mobile-discovery`)

Main working tree, you own: the Home, Explore, Search and Map tabs/screens, Event detail, Place detail (with GoingPanel), Hangouts, share flows (native sheet, copy, Instagram Stories card), add to calendar, ad placements on your screens, `apps/mobile/src/features/discovery/**` and the corresponding `app/` route files, `docs/irl/progress/mobile-discovery.md`. The parallel `mobile-social` stream owns Create, plans, communities, profile, activity, messages and organiser tools. **Shared files** (design system, motion kit, config, i18n, api, updates): add, do not rewrite; i18n keys in your own namespace (`discovery.*`). The native contract is frozen: do not add native modules (it changes the fingerprint); if one is truly required, note it and stop for the lead.

Read first: [CONTRIBUTING.md](../CONTRIBUTING.md) (incl. 1b), [UX-BAR.md](../UX-BAR.md), `apps/mobile/README.md`, `docs/irl/progress/mobile.md`, `docs/irl/OTA.md`, [API.md](../API.md), `packages/shared/src/types.ts`, `docs/irl/notes/*.md`.

**The real backend runs locally:** `scripts/irl-dev.ps1 -Start` (from the emulator: http://10.0.2.2:8080). Demo codes from `/v1/dev/last-email-code`.

## Deliver
1. **Home:** all section kinds, hero carousel with parallax and auto-advance, rails, pull to refresh, city selector, "Near me", curated banner, skeletons, offline, ads between sections (test units, feature flag `features.ads`).
2. **Explore + Search:** category tiles, filter sheet (today/tomorrow/weekend/date, category, price, free, distance, sort), suggestions, recent searches (clear), tabbed results, pagination.
3. **Map:** MapLibre with OpenFreeMap (attribution visible), pins/clusters, preview pager, "search this area", list/map switch, manual city, location only on tap.
4. **Event detail:** shared-element cover, all fields, map, attendees/friends, Save/Interested/Going with burst animation and haptics, share, Instagram Story card, calendar, comments, similar, report; booking link opens in-app browser.
5. **Place detail + Hangouts:** art/photo, OSM attribution, GoingPanel (date strip, who's going, visibility sheet, "Make it a plan"), type chips and sorts, upcoming events.
6. **Deep links** for these screens verified with `adb shell am start`.
7. **Quality:** UX-BAR measurements on home and rails (`dumpsys gfxinfo`), screenshots at 360x640 and a large phone, light/dark, Hindi; emulator walkthrough of anonymous browse -> sign in -> going -> share. `typecheck`, `lint`, `test` pass. Only one emulator exists: coordinate with `mobile-social` through the progress notes (check `adb devices` and do not wipe app data while the other is testing; prefer separate AVDs if possible).
Report per CONTRIBUTING section 6; keep the progress note current.
