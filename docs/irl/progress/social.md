# Progress: social stream (branch `irl-social`)

Brief: `docs/irl/briefs/social.md`. Rules: `docs/irl/CONTRIBUTING.md`.

Commands (PowerShell):

```
$env:JAVA_HOME='C:\Users\parimalkumar\Desktop\Projects\vanishr\.tools\jdk21'; $env:PATH="$env:JAVA_HOME\bin;$env:PATH"
mvn -q -B -pl irl-api test "-Dtest=SocialGraphTest,ProfileTest,NotificationsTest,CommunityTest"   # add more classes as they exist
```

## Status (updated after every step)

* Resume 1 (28 Dec 2026): the previous instance had produced nothing. `git merge irl-around` done at the start.
* Order of work: V1200 schema -> notifications -> social graph + profile -> communities -> plans + invitations + jobs -> messaging -> seeders -> erasure/export -> notes.
* Committed and green (98 tests): schema, notifications, social graph, profile, communities, plans, invitations, jobs, messaging (SocialGraphTest, ProfileTest, NotificationsTest, CommunityTest, PlanTest, MessagingTest).
* Written, first run pending: `AccountLifecycleTest` (erasure + export), `DemoSeedersTest`; `*Erasure` contributors and the three demo seeders are in the tree.
* Left: run the two new test classes, EXPLAIN findings for the hot paths (messages poll, conversation list, notifications), mutation spot checks, `docs/irl/notes/social.md`, full-module test run (`mvn -q -B -pl irl-api test`), final report.

## Done (code in tree)
* `V1200__irl_social.sql`: plan job columns, follow/community/conversation indexes, `conversations.created_by/outreach`.
* `notifications/`: `NotificationsController/Service`, `NotificationsMaintenance.purge()` (+ nightly `@Scheduled`), `Notifier` (recipient-language wrapper around `NotificationService`, `Notifier.Copy` = en/hi), `Targets`.
* `social/`: `SocialController/Service` (follow, requests, block, lists), `ProfileService` (`UserProfile`), `Cards` (EventCards/VenueCards providers), `Responses` (public cache + ETag), `Patch` (JSON PATCH helper).
* `communities/`: `CommunityController/Service`, `CommunityCardsService` (`Spi.CommunityCards`).
* Tests: `social/SocialTest` (base: `SocialTestConfig` has a recording push sender and a minimal `Spi.EventCards`; scheduled jobs off through `irl.social.jobs.enabled=false`), `SocialGraphTest`, `ProfileTest`, `notifications/NotificationsTest`, `communities/CommunityTest`.

## Verified
* `SocialGraphTest`, `NotificationsTest`, `ProfileTest`: 24 tests, one cache-header assertion fixed; `CommunityTest` being run (see the final report).

## Left
* plans + invitations + jobs, messaging, seeders (communities 40, plans 50, graph 60), erasure/export contributors, `docs/irl/notes/social.md`, full test run.

## Decisions and gotchas
* Packages: `app.irlaround.api.{social,communities,plans,messaging,notifications}`.
* PUT follow answers 200 `{ "following": "accepted" | "pending" }` (the client types it as void); PUT community membership answers 200 `{ role, status }`; other void endpoints are 204.
* Profiles: blocked in either direction, deleted and suspended are 404. `private` and `followers` profiles show details only to accepted followers (private additionally needs approval to follow). Follower/following lists of a profile the viewer may not see are an empty page. Counts of followers/following are always shown.
* `@JsonUnwrapped` records (PlanDetail, CommunityDetail) cannot be replayed by `Idempotency.run` as typed objects, so create endpoints replay `JsonNode`.
* `Idempotency.guard` runs after validation, just before the insert, so a failed request can be corrected and resent.
* Event invitations are created by the discovery stream (`POST /v1/events/{id}/invite`); this stream lists and answers them.
