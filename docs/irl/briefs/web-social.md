# Brief: WEB SOCIAL, CREATE and ADMIN pages (wave 2, stream `web-social`)

Main working tree, you own: `/create` (event, Squad Plan, community, "I'm going" flows), `/plans`, `/plans/[id]`, `/p/[token]` (public share preview and join), `/communities`, `/[city]/communities/[slug]`, `/u/[username]`, `/o/[slug]` (organiser page), `/activity` (notifications, invitations, follow requests), `/inbox` (conversations and messages), `/profile` (own, edit, saved, going), `/organizer/**` (organiser tools and analytics), `/admin/**` (dashboard), `apps/web/src/features/social/**`, `features/admin/**`, `docs/irl/progress/web-social.md`. The parallel `web-discovery` stream owns home, explore, search, map, event and place pages. **Shared foundation files:** add, do not rewrite; small changes noted in your progress file; i18n keys in your own namespace files (`social.*`, `admin.*`).

Read first: [CONTRIBUTING.md](../CONTRIBUTING.md) (incl. 1b), [UX-BAR.md](../UX-BAR.md), `apps/web/README.md`, `docs/irl/progress/web.md`, [API.md](../API.md), `packages/shared/src/types.ts`, `docs/irl/notes/*.md` (backend deviations).

**The real backend runs locally:** `scripts/irl-dev.ps1 -Start` (API http://localhost:8080, demo users `demo.*@demo.irlaround.invalid`, `demo.admin`, `demo.mod`; codes from `/v1/dev/last-email-code`). Develop and test against it.

## Deliver
1. **Squad Plans:** create (options from events/places, date, link policy), detail with approval voting and animated bars, voter avatars, finalize with confetti, members, invite (followers, link copy/share), chat, leave/cancel; the public `/p/[token]` preview (no member list) with join.
2. **Communities:** list, detail, join/approval, posts (create, image, event link, pin, delete), members and moderation, community chat.
3. **Profiles:** own and others (privacy states), follow/requests, followers/following, upcoming, attended, block and report, edit profile with avatar upload (crop client side), going list, saved.
4. **Create:** event (all fields, image upload, map pin picker, price, visibility, preview, publish states "in review"), community, plan, "I'm going" picker (search a place, date, visibility). Validation shows every field error; idempotency keys; drafts survive navigation.
5. **Activity and inbox:** notifications with deep links and mark-read, invitations, follow requests; conversations list and message thread with polling, optimistic send, read state, mute, report.
6. **Organiser tools:** create organiser, verification request, manage events (edit, cancel), announcements, analytics charts (no heavy chart library; small SVG charts).
7. **Admin dashboard** (role checked server side; 404 for others): overview, users (suspend/restore/role), events (queue approve/reject, featured, duplicates/merge), venues, organisers (verify), communities, reports queue with actions, cities (add/edit/go live), sources and CSV import (dry run + apply), curated collections, analytics (totals, daily series, retention, top events), audit log. Tables must be usable on tablet widths.
8. **Quality:** UX-BAR gates, screenshots at 390x844 and 1440x900 light/dark + Hindi; Playwright against the real backend: plan create -> share link -> second user joins and votes -> finalize; community join and post; follow and message; admin approves a pending event and resolves a report. `typecheck`, `lint`, `test`, `build` pass.
Report per CONTRIBUTING section 6; keep the progress note current.
