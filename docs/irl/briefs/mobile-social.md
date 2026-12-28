# Brief: MOBILE SOCIAL screens (wave 2, stream `mobile-social`)

Main working tree, you own: Create (event, Squad Plan, community, "I'm going"), Squad Plan screens and the `/p/:token` join flow, communities, profiles (own and others, edit, followers, saved, going), Activity (notifications, invitations, follow requests), Messages/chat, organiser tools and analytics, report and block flows, push-notification tap routing, `apps/mobile/src/features/social/**` and the corresponding `app/` route files, `docs/irl/progress/mobile-social.md`. The parallel `mobile-discovery` stream owns Home, Explore, Search, Map, Event and Place screens. **Shared files:** add, do not rewrite; i18n keys in your own namespace (`social.*`). The native contract is frozen: do not add native modules; if one is truly required, note it and stop for the lead.

Read first: [CONTRIBUTING.md](../CONTRIBUTING.md) (incl. 1b), [UX-BAR.md](../UX-BAR.md), `apps/mobile/README.md`, `docs/irl/progress/mobile.md`, [API.md](../API.md), `packages/shared/src/types.ts`, `docs/irl/notes/*.md`.

**The real backend runs locally:** `scripts/irl-dev.ps1 -Start` (from the emulator: http://10.0.2.2:8080), demo users and dev codes.

## Deliver
1. **Create** quick-action sheet -> event (all fields, image from the system picker, map pin, preview, "in review" state), plan (options from events/places), community, "I'm going".
2. **Squad Plans:** list, detail with approval voting and spring bars, voter avatars, finalize confetti, members, invite via share sheet, chat, leave/cancel, public join screen for links.
3. **Communities:** discover, detail, join/approval, posts with images, members and moderation, chat.
4. **Profiles:** own and others (privacy states), edit, avatar upload, follow/requests, followers/following, saved, going, block and report.
5. **Activity and messages:** notifications with deep links, invitations, follow requests, unread badges on the tab; chat list and thread with polling, optimistic send, read state, mute, report; push tap routing.
6. **Organiser tools:** create, verification, events manage/cancel, announcements, analytics.
7. **Quality:** UX-BAR, screenshots at 360x640 light/dark and Hindi, emulator walkthrough: sign in as two demo users on the same device (sign out/in) and complete plan create -> link -> join -> vote -> finalize -> chat. `typecheck`, `lint`, `test` pass. Coordinate emulator use with `mobile-discovery`.
Report per CONTRIBUTING section 6; keep the progress note current.
