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
* All strings in `i18n/social.en.ts` and `social.hi.ts` (598 keys each).

## Notes for mobile-shell

* The tab badge needs no new hook: `TabBar` already reads `['notifications','unread-count']`, the key the activity screens
  keep fresh.
* Settings could link to `/profile/people?mode=blocked` for the blocked list (profile menu already does).
* `paths.myPlans` etc. live in `features/social/kit/nav.ts`; push/notification targets use `routeForTarget` unchanged.

## Contract gaps found

1. `PlanOption` has no `createdBy`, so only the host is offered "remove option".
2. Community create/detail returns no review status; the app checks visibility anonymously after creating.
3. A join request cannot be declined without banning (members `PUT` accepts only `active|banned`).
4. No `GET /v1/conversations/{id}`; the thread finds it by paging the list.
5. `UserSummary` has no follow relationship; the app loads the viewer's following list, pending requests are unknown.
6. `PlanSummary`/`PlanPreview` have no timezone; `Asia/Kolkata` is assumed there.
7. No endpoint lists an organiser's pending or rejected events.
8. `Conversation` has no member role, so community moderators cannot remove others' chat messages from the app.
9. No read receipts; a sent message shows only "Sent".
