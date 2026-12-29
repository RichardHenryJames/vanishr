# Progress: web social, create and admin (`web-social`)

Brief: `docs/irl/briefs/web-social.md`. If you resume, read this, `git log --oneline -- apps/web` and continue at the first unchecked item.
Owner order: write the code completely first; run tests/emulator later. Verify with `npx --no-install tsc --noEmit -p .` and `npm run lint` in `apps/web`.

## Checklist

- [x] 1. Strings `social.*` (en, hi) and shared blocks (`src/features/social/{lib,ui,chat}`): drafts, upload + crop, report, share, people picker, entity search, confetti, chat thread.
- [x] 2. Squad Plans: `/plans`, `/plans/[id]`, `/p/[token]`.
- [x] 3. Communities: `/communities`, `/[city]/communities/[slug]`.
- [x] 4. Profiles: `/u/[username]` (+ followers/following), `/profile/**`, `/o/[slug]`.
- [x] 5. Create: event (+ `?edit=`), plan (prefill from venue/date/event), community, "I'm going"; map pin picker; drafts.
- [x] 6. Activity (All, Unread, Invites, Requests) and inbox: `/activity`, `/inbox`, `/inbox/[id]`; shell links (side nav, phone header inbox button, profile rows).
- [x] 7. Organiser tools: `/organizer` (list, create), `/organizer/[id]` (insights with charts, events edit/cancel, updates, settings + verification).
- [x] 8. Admin: `/admin/**` (overview, people, events queue/featured/duplicates/merge + staff edit at `/admin/events/[id]`, places, organisers, communities, reports, cities, sources + CSV import dry run/apply, collections, analytics, audit); strings `admin.*`; 404 for non-staff (cities admin only).
- [x] 9. Final typecheck, `npm run lint` and `vitest run` (40 passed) are clean. No build, browser or Playwright run yet (owner order: tests later).

## Unverified (needs a running stack)

Everything above was written against the API contract and the Java code, but not yet clicked through in a browser: screenshots, 360 px and dark/Hindi checks, map pin picker, image crop upload, CSV dry run/apply, and the Playwright journeys from the brief.

## Contract gaps (API or shared client)

- `CommunityDetail` has no status, so "pending review" is only a generic note; a join request can only be declined by banning.
- Shared client: `setMember` lacks role `owner`; no community invite/pin/attach or plan-token rotate; `follow`/`joinCommunity`/`announce` typed `void` (covered in `features/social/lib/api.ts`).
- Client `saveCity`/`saveSource`/`saveCollection` send `id`, which the API rejects; admin screens call `request()` instead. No client method for `DELETE /v1/admin/sources/{id}`.
- `EventSourceRow` lacks `cityId`, `termsUrl` and refresh interval, so the edit form cannot prefill them (only filled fields are sent).
- Organiser analytics rows have no slug (the event is fetched when "View" is pressed); follower lists carry no relationship, so no follow buttons there.
- No unread-message count endpoint: the inbox badge sums the first page of conversations. No `GET /v1/conversations/{id}`: the open chat is found by paging the list.

## Changes to shared foundation files (small, additive)

- `src/lib/routes.ts`: community, plan, user, organizer pages are now available; `routes.plan(id)`; `NAV` entries for plans, communities, inbox, organizer, admin.
- `src/components/cards/SocialCards.tsx`: `PlanCard` links to the plan.
- `src/components/shell/{create-actions,CreateSheet}`: every action is built (no "soon" badges); unused `create.soonBody/planFor/planSoonBody` strings removed.
- `src/components/shell/{Inbox.tsx (new),TopBar,SideNav}`: messages button with unread badge and secondary links.
- `src/components/activity/ActivityView.tsx`: invites and follow-request tabs; links for plan, conversation and follow-request notifications.
- `src/components/ui/Tabs.tsx`: tab list scrolls sideways instead of overflowing at 360 px.
