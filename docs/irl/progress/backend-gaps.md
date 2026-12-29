# Backend gaps reported by the frontend (branch `irl-around`)

Source: `mobile-social.md` contract gaps plus lead additions. Verify: `mvn -q -B -pl irl-api "-DskipTests" test-compile` (JDK 21) and
`npm run typecheck`, `npm test` in `packages/shared`. Integration tests need Docker, which was not running: **written and compiled, never run**.

## Status

- [x] 1. `GET /v1/collections/{id}` (public) -> `CollectionDetail`; `api.collections.get`. `feed/CollectionService`, test in `HomeFeedApiTest`.
- [x] 2. `PUT .../members/{userId}` status `removed` declines a request or removes without banning; `api.communities.removeMember`. Test in `CommunityTest`.
- [ ] 3. `GET /v1/conversations/{id}`.
- [ ] 4. Chat moderation for community moderators and plan hosts; `Conversation.canModerate`.
- [ ] 5. `timeZone` on plan summary, detail and preview.
- [ ] 6. `createdBy` on plan options; creator may remove while voting is open.
- [ ] 7. `GET /v1/organizers/{id}/events?status=`.
- [ ] 8. `CommunityDetail.status` for owner and moderators.
- [ ] 9. SEO JSON-LD organiser URL `/o/{slug}`.
- [ ] 10. Events map date and price filters.
- [ ] 11. `viewerGoing`/`viewerDate` on hangout cards.
