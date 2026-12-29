# Mobile social progress (`mobile-social`)

Read top to bottom to continue if interrupted. Owner order: finish code first (no emulator/tests/builds yet).

## Resume state

**Code complete and committed.** `npm run typecheck` passes; ESLint on every social path is clean. Nothing has run on a
device or emulator yet. Verify with `npm run typecheck` and `npm run lint` in `apps/mobile`.

## Done

* CreateSheet (Event, Plan, Community, I'm going) and four create flows (event also edits, `editId`/`organizerId`).
* Squad Plans: list, detail (approval voting, voter avatars, finalise with confetti, members, invite, chat), public
  invite preview `/p/:token`.
* Communities: discover, detail (join/approval, posts with photos, members, moderation, chat).
* Profiles: own, others (privacy states), edit with avatar, followers/following/requests/blocked, saved.
* Activity (invitations, follow requests, notifications, messages), inbox and chat thread (optimistic send, polling, mute,
  report, block).
* Organiser tools: create/edit, verification, events (cancel), announcements, analytics with SVG charts; public `/o/:slug`.
* All strings in `i18n/social.en.ts` and `social.hi.ts` (624 keys each).
* Backend gap fixes wired: decline/remove members without ban (ban stays separate), `conversations.get`/`unreadCount`,
  moderator message removal, plan `timeZone`, option removal by its creator, community review status, organiser events
  with status filters and rejection reason (edit resubmits), typed follow/announce/invite results, invite-link reset,
  analytics rows open the event.

## Notes for mobile-shell

* The tab badge needs no new hook: `TabBar` already reads `['notifications','unread-count']`, the key the activity screens
  keep fresh.
* Settings could link to `/profile/people?mode=blocked` for the blocked list (profile menu already does).
* `paths.myPlans` etc. live in `features/social/kit/nav.ts`; push/notification targets use `routeForTarget` unchanged.

## Notes for mobile-discovery

* `cards/cards.tsx` `PlanCard` now uses `plan.timeZone` (one line, left uncommitted next to your work in that file; please
  include it when you commit).

## Remaining gaps

1. `UserSummary` has no follow relationship; the app loads the viewer's following list, pending requests are unknown.
2. No read receipts; a sent message shows only "Sent".
3. Plan, community and organiser creates use `api.request` to keep one idempotency key across retries, and follower
   lists use it for `limit=50` (the client methods have neither option).
4. Community cards (`/v1/me/communities`) carry no review status; only the detail screen shows it.
