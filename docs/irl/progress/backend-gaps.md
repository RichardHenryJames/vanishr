# Backend gaps reported by the frontend (branch `irl-around`)

Source: `mobile-social.md` contract gaps plus lead additions. Verify: `mvn -q -B -pl irl-api "-DskipTests" test-compile` (JDK 21) and
`npm run typecheck`, `npm test` in `packages/shared`. Integration tests need Docker, which was not running: **written and compiled, never run**.

## Status

- [x] 1. `GET /v1/collections/{id}` (public) -> `CollectionDetail`; `api.collections.get`. `feed/CollectionService`, test in `HomeFeedApiTest`.
- [x] 2. `PUT .../members/{userId}` status `removed` declines a request or removes without banning; `api.communities.removeMember`. Test in `CommunityTest`.
- [x] 3. `GET /v1/conversations/{id}`; `api.conversations.get`. Test in `MessagingTest`.
- [x] 4. Plan hosts (and staff in event chats) may remove messages like community moderators; `Conversation.canModerate`. Test in `MessagingTest`.
- [x] 5. `timeZone` on `PlanSummary`, `PlanDetail`, `PlanPreview`. Tests in `PlanTest`.
- [x] 6. `PlanOption.createdBy`; creators remove their option only while voting is open (deadline included). Test in `PlanTest`.
- [x] 7. `GET /v1/organizers/{id}/events`; `api.organizers.events`. Test in `OrganizersApiTest`.
- [x] 8. `CommunityDetail.status` for owner, moderators and staff. Test in `CommunityTest`.
- [x] 9. SEO JSON-LD (and the admin report preview) link organisers at `/o/{slug}`. Test in `SeoApiTest`.
- [x] 10. Events map takes `when`, `from`, `to`, `free`, `priceMax` like the list. Test in `EventListApiTest`.
- [x] 11. `HangoutCard.viewerGoing`/`viewerDate` (batched). Tests in `HangoutsApiTest`, `PlacesHomeSectionsTest`.
- [x] 12. Shared client: admin saves no longer send `id`; `admin.removeSource`, community `invite`/`pinPost`/`unpinPost`/`attachEvent`/`detachEvent`, `plans.rotateShareToken`, `setMember` role `owner`, typed `follow`/`join`/`announce`/`plans.invite`. Test in `packages/shared/test`. Web and mobile typecheck.
- [x] 13. `EventSourceRow.cityId`, `termsUrl`, `refreshIntervalMinutes`. Test in `AdminSourcesTest`.
- [x] 14. `GET /v1/conversations/unread-count` (`api.conversations.unreadCount`; blocked senders no longer count in the list either); `slug`/`citySlug` on analytics event rows. Tests in `MessagingTest`, `OrganizerAnalyticsTest`.

## Verified (final)

`mvn clean test-compile` of `irl-api`, `packages/shared` typecheck and 7 tests, `apps/web` and `apps/mobile` typecheck: all pass.
Not verified: no integration test or SQL has run (Docker was down). Run `mvn -q -B -pl irl-api test` first.

## For the apps (nothing has to change to compile)

- Web and mobile: decline/remove members with `communities.removeMember` instead of banning; use `conversations.get` and
  `conversations.unreadCount` (web `components/shell/Inbox.tsx` sums one page); show plan times in `timeZone`; offer "remove option"
  to `createdBy`; offer message removal when `canModerate`; show `CommunityDetail.status`; add `/collections/{id}` screens.
- Optional cleanup of workarounds: web `features/social/lib/api.ts` and raw `request()` calls in `features/admin/{Cities,Sources,Collections}.tsx`;
  web admin source form can prefill `cityId`/`termsUrl`/`refreshIntervalMinutes`; web `Members.tsx` cast on `setMember`;
  mobile casts in `FollowButton.tsx`, `app/plan/[id].tsx` and raw community requests in `app/community/[city]/[slug].tsx`.
