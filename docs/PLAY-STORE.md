# Google Play readiness: candidate 0.4.8

## Current artifact note: 0.5.6 / code 37

The historical candidate labels below are not the current artifact version.
0.5.6 corrects fresh Google/password account-deletion confirmation at the
phone/server clock boundary and adds explicit confirmation retry/success UI.
No relay update is needed. Google-provider responses were synthetic in the
deletion regressions; actual affected-phone provider acceptance is unverified.
0.5.5 adds bounded standard-libsignal offline first-message keys and requires
schema 12. Both senders and the receiving admin need the updated client; the
admin must open it once to publish its own public fallback. The separate
Play-only bundle retains Google configuration and excludes the website updater.
Its build/verification does not submit it to Play or resolve the existing
remote-photo consent, reviewer access, signing, teen-safety or policy gates.
The Motorola Android 16 black-screen report remains an unverified device outcome.
See [current release evidence](VERIFICATION.md#release-056--google-and-password-account-deletion-confirmation).

**0.6.2 and Play policy.** The Play bundle still has no way to update itself or load
code. From 0.6.2 it does read a small *signed settings file* (a notice, off-switches for
three features and a hint that a newer version exists) from the download site; that is
data, not executable code, so Play's "Device and Network Abuse" restriction on
downloading code from outside Play is not touched, and everything that can change the
app's behavior beyond those switches still ships only as a new bundle through Play. The
request is new for the Play build, so re-check the Data safety answers (network data below)
and the privacy-policy page, which now names it. Google sign-in on a Play install needs
the Play app-signing certificate registered, see
[GOOGLE-SETUP.md](GOOGLE-SETUP.md#phone-installs-from-google-play-play-app-signing).

**0.6.3 and Play policy.** The Play bundle still cannot update itself or load code. From 0.6.3 it can also
fetch a second small signed file, the official admin's identity certificate, but only when the app finds that
the admin's identity is not the one it has built in, at most every ten minutes; it is data (an account, a
device and a fingerprint), not executable code, and the app uses it only to move one pin. The request carries
no account tokens or identifiers. Re-check the Data safety answers (network data below) and the privacy-policy
page, which names it. A Play install of 0.6.2 or earlier cannot follow the admin's new phone; the version that
fixes it has to reach those users through Google Play.

Status: **DRAFT / NOT READY TO SUBMIT**. Reviewed against the working tree and
official Google guidance on 2 October 2026. The candidate is **0.4.8, code 28**;
the current public development release remains **0.4.7, code 27** until the
0.4.8 artifacts and matching schema-10 relay are published. A locally built
bundle, public policy page, passing test or completed checklist is not Google
Play approval, legal certification or an independent security audit.

### Implementation and publication update

The currently published development release is **0.4.7/code 27** on the public
download site, with the matching schema-9 relay and
app/privacy/deletion/Terms pages. Candidate **0.4.8/code 28** adds bilateral
official-admin chat-list enrollment and requires the schema-10 relay.
The final Play-specific AAB passed signing and official bundle validation;
54 targeted Android tests, 42 relay/provider tests, six unit tests and live
synthetic-account safety checks passed. Its external APK updater is excluded.
Public verification covered all 30 served files, six pages, eleven redirects
and nine protected/missing paths. See [verification](VERIFICATION.md#release-046--play-candidate).

Nothing was uploaded to Play Console. The website publication checks below
are now demonstrated; the remaining declaration, account, signer enrollment,
moderation/mail handling and consent decisions belong to the account holder.

This document records concrete release gates and a Data safety **draft**, not
pre-approved Play Console answers. Reconcile it with the final client, relay,
merged release manifest, dependency inventory and operator practices before
submission. The account holder makes and signs the Console declarations.

## Public resources

| Purpose | Intended public URL |
| --- | --- |
| App and website Privacy policy | <https://vanishr-download.vercel.app/privacy/> |
| Account and associated-data deletion request | <https://vanishr-download.vercel.app/delete-account/> |
| Terms / community and acceptable-use standards | <https://vanishr-download.vercel.app/terms/> |
| Child-safety standards and escalation | <https://vanishr-download.vercel.app/terms/#child-safety> |
| Support, privacy, deletion and child-safety contact | <mailto:richardhenryjames64@gmail.com> |

The email above was supplied by the account holder. It is not evidence that the
mailbox is continuously monitored or that an independent moderation team exists.
Do not invent a company/legal entity, postal address, response SLA, age decision,
COPPA certification, GDPR-compliance claim or security-audit badge.

- [x] Static app-specific privacy, deletion and Terms templates exist under
  [download](../download/), with desktop/mobile/footer links, sitemap entries,
  canonical URLs and machine-readable discovery in [llms.txt](../download/llms.txt).
- [x] The deletion resource contains a real mailto request plus a copyable address
  and subject; no app reinstall, login, password, token or upload is needed to
  **request** deletion.
- [x] The [renderer](../scripts/render-website.ps1) includes both new routes in its
  page allowlist, checks canonical URLs and sitemap coverage, and generates CSP
  hashes for page JSON-LD. Existing consent-only analytics behavior is unchanged.
- [x] Candidate source defines policy version `2026-10-02`, the public support
  email and the Privacy/Terms/deletion URLs in
  [PlayPolicy](../android/app/src/main/java/app/vanishr/android/PlayPolicy.java).
  [MainActivity](../android/app/src/main/java/app/vanishr/android/MainActivity.java)
  gates initial sign-in and chat access on explicit Terms acceptance and wires
  policy, deletion and support entry points. The summary describes automatic
  This records source integration, not signed-build/runtime verification.
- [x] Publish only an audited static distribution after explicit approval.
  The 31-file bundle was audited and published; verification evidence is linked above.
- [x] Check each deployed URL anonymously, on mobile and without JavaScript:
  HTTPS, HTTP 200, no login/geoblock, readable HTML (not a PDF), correct canonical,
  working mailto/copyable email, and working `/index.html` redirects.

### Foreground-service declaration draft

`FOREGROUND_SERVICE_DATA_SYNC` / `dataSync` currently covers the network transfer
of requested photos and thumbnails, not chat presence, an invisible monitor or
a continuous gallery backup. Deferral prevents the requester from immediately
browsing an active session; interruption ends or interrupts that bounded
transfer. The service is not automatically restarted after force-stop.

- [ ] Describe automatic initiation honestly when selecting the Console use
  case; do not call every owner session owner-initiated.
- [ ] Provide Google's requested video showing every step, required permissions,
  notification and End access, background/lock behavior and the 15-minute limit.
- [ ] Explain why the transfer needs a foreground service rather than deferred
  work, and assess the user-initiation/user-benefit requirements. Declaration of
  a technically valid service type is not approval of this use.
- [ ] Validate current Android/OEM foreground-service and notification behavior.
  Screenshots and demonstration evidence still need the operator; none is
  fabricated by this document.

**Change in 0.5.7 (direct-download APK only; no Play bundle was built): encrypted contacts
backup.** A second service,
`BackupService`, uses the same permission and `dataSync` type to upload an opt-in,
client-encrypted backup of verified contacts and nicknames (never messages, photos or
keys). It starts only while the app is visible, from Turn on backup / Back up now or the
once-a-day refresh of an enabled backup, runs for seconds (30-second call timeout; Android's
timeout callback stops it), shows a Cancel action and is not restarted after force-stop.
Deferral delays only the backup refresh; interruption keeps the previous server copy and
retries after 30 minutes. This contradicts the 0.5.1 answers ("NOT backup/restore"), so
before any Play build includes it:

- [ ] Re-declare `dataSync` with the backup-and-restore use case, for both services, and
  refresh the demonstration video to show Turn on backup, the recovery key, the upload
  notification with Cancel and a restore on a second phone (synthetic accounts only).
- [ ] Re-check the Data safety form: the backup is a client-encrypted copy of the contact
  list that the developer cannot read; confirm Google's end-to-end-encryption exemption
  wording rather than assuming it.
- [x] The public privacy, security, delete-account and Android pages describe the 0.5.7 backup
  (opt-in, contacts only, 90 days from the last upload, deleted on turn-off and with the
  account, no recovery without the key). Re-check that wording against Google's definitions
  before a Play submission; the in-app policy version was not changed.
- [ ] Relay schema V13 is deployed before the direct-download APK is offered; the
  [verification record](VERIFICATION.md#release-057--encrypted-contacts-backup) lists exactly what was
  and was not tested, and a Play build still needs its own physical-device and OEM check.

## Account deletion and safety contract gates

The following is the **0.4.7 implemented contract**, verified with the matching
schema-9 relay. The earlier 0.4.5 client does not expose its controls. Read the
[API](API.md), relay implementation and integrated client tests.

- [ ] `DELETE /account` accepts only fresh, at-most-five-minute `ENROLL`
  authorization after account-only password/Google reauthentication and exact confirmation
  `DELETE`. The owner is derived from authentication; a request cannot select
  another account. A normal `DEVICE`/remembered token is insufficient.
- [ ] Before the initial deletion request, the client must atomically persist
  the random `deletionProof` and original account UUID in that account's
  encrypted storage, then include the proof in the request. Do not log, email,
  display in a public form or put the proof in a URL. Legacy proof-less server
  compatibility does not provide lost-response recovery for the candidate.
- [ ] Complete durable account/profile/credential, device/public-key,
  membership and association cleanup. Invalidate the deleted account's relay
  access. The permanent admin reservation must preserve **only** its immutable
  random UUID to prevent a replacement admin, not the deleted admin's username,
  password verifier, Google subject or public device profile. The bounded
  deletion receipt below is a separate, explicitly disclosed retention record.
- [ ] The requesting client removes only that account's encrypted local
  partition after an explicit `DELETED` response matching the originally saved
  UUID. `DELETE` returning 204 alone, failure, lost responses, arbitrary 401/404,
  or wrong-account/provider proof must not authorize local cleanup or erase
  other accounts. Persisted proof is needed to recover after server completion
  when the account no longer exists.
- [ ] Verify failed-cleanup recovery from persistent `DELETING` state. Prior
  credentials may already be revoked; normal account/device use and enrollment
  are rejected. `POST /account/deletion/status` and
  `POST /account/deletion/retry` take the saved proof without a bearer token
  and return `userId`, `state` and `expiresAt`. A continuation proof cannot
  start deleting an active or different account. Keep local data for `PENDING`,
  missing/expired proof, UUID mismatch or unconfirmed completion. Do not use
  a normal Google signup to recreate an erased account as a recovery shortcut.
  Concurrent cleanup can return `503 safety_operation_in_progress`; legacy
  unattributable uploads can return `503 legacy_media_pending` until their
  original upload TTL (at most five minutes) expires. Neither authentication
  nor a continuation proof bypasses that guard or turns pending into success.
- [ ] Reconcile and test the
  [V9 deletion receipt](../relay/src/main/resources/db/migration/V9__bounded_account_deletion_receipts.sql)
  and [DeletionReceipts](../relay/src/main/java/app/vanishr/relay/DeletionReceipts.java):
  only the proof's SHA-256 digest, original random account UUID,
  `PENDING`/`DELETED` state, creation time and expiry time are stored. No
  plaintext proof, name, login credential, Google subject or content is kept
  in the receipt. `DELETED` commits atomically with SQL account erasure; the
  receipt deliberately survives account deletion and Redis resets.
  Its fixed lifetime is 24 hours from creation, never extended by status/retry.
  Logical expiry is immediate; the scheduled purge runs every minute while
  the service is running, so interruption may delay physical row removal.
  Validate lost-success-response, restart/Redis-reset and expiry recovery
  without turning an unavailable receipt into successful deletion.
- [ ] Handle `404 deletion_proof_unavailable`, `409 deletion_proof_conflict`
  and `429 rate_limited` explicitly. Status is limited to 30 requests/minute
  per proof; retry to five/minute per proof. None confirms account erasure.
- [ ] For **all saved-account Google reauthentication**, bind `expectedUserId`
  into the one-use Google challenge and require the freshly verified subject
  to map to that exact existing UUID. A missing/mismatched account must return
  `401 authentication_failed` without creating an account. Ordinary Google
  signup without `expectedUserId` remains a separate, unchanged flow.
- [ ] Document/test queued ciphertext cleanup and read denial under the existing
  absolute lifetimes, no more than 24 hours from original acceptance. Shared
  already-delivered copies follow original expiry; deletion cannot erase a
  malicious recipient's copies or remotely wipe an offline installation.
- [ ] Confirm in-app **Block user**, **Report user** and **Report message/content**
  are reachable and work end to end. A block stops new direct interaction; do
  not claim it erases past copies or removes all shared-group context. Reconcile
  exact group behavior with the relay owner before stronger public wording.
- [ ] Reports are optional metadata only: random report ID, reporter/target
  account IDs, selected reason, timestamps/deadline and optional message/group
  IDs. No plaintext, images, free-text evidence or screenshots are uploaded.
  Admin review has an absolute 30-day maximum from submission; reads/retries
  must not refresh it. Completed account deletion removes reports submitted
  by **or targeting** that account, without a residual safety-report retention
  exception. Deleting the pinned admin clears the entire undeliverable report
  queue. Verify these removals before claiming deletion is complete.
- [ ] When no currently enabled pinned admin exists, `POST /safety/reports`
  returns `503 safety_review_unavailable`. The client must not show a successful
  submission or imply moderation exists. Keep the published email contact
  available without claiming it is continuously staffed.
- [ ] Human admin review, restriction/removal and escalation procedures actually
  exist. A report queue or a Mark reviewed button is not proof of effective
  moderation. Establish triage, handling of admin-related complaints and lawful
  child-safety escalation; no guaranteed SLA is currently specified.

### External deletion and support operation

- [ ] Confirm control of `richardhenryjames64@gmail.com` and actually monitor
  requests. No live email or account action was performed by this task.
- [ ] Dry-run an email deletion request for a **synthetic isolated** account
  without reinstalling. Request only current username and account UUID if known,
  not a password/token, deletion proof, identity document or private conversation.
- [ ] Establish safe password/provider ownership verification by the operator
  before deletion. Knowledge of a username/UUID or sender email is not proof;
  Google email/name/photo are not stored and usernames can be reused. A published
  mailto path is not an implemented web authentication workflow.
- [ ] Reply with next steps and completion or failure information. Do not make
  the user re-download merely to submit a request and do not promise an
  unimplemented response/completion time.
- [ ] Set and document the actual mailbox/verification record retention and
  provider deletion process. No automatic support-mail expiry exists in app
  code; the public policy says the app's 24-hour and 30-day TTLs do not apply
  to email. Do not invent a fixed provider/backup purge deadline.
- [ ] Keep privacy/deletion/abuse requests out of public GitHub issues.
  Do not accept CSAM uploads as report evidence.

## Data safety draft: inspect, classify, then answer

Do **not** submit "no data collected" because message content is encrypted.
Google's definitions of collection, sharing, ephemeral processing, service
providers and user-initiated transfers must be applied to each actual flow.
Random IDs are not automatically anonymous. Include SDK behavior and all
versions/configurations distributed through Play, not just one test run.

| Data / likely Console category | Actual path and purpose | Required / optional and retention | Draft decision / work remaining |
| --- | --- | --- | --- |
| Personal info: User IDs | Username, random account UUID and Google subject mapping in [AccountDirectory](../relay/src/main/java/app/vanishr/relay/AccountDirectory.java); authentication, lookup, account management and routing | An account identifier is required; Google subject is only for Google accounts. Account/profile records last until deletion; UUID-only admin reservation and the bounded deletion receipt below are explicit exceptions | Collection: yes for account identifiers. Use app functionality/account management; assess security purposes and every sharing recipient |
| Personal info: Name | Optional shared `displayName`, chosen by the user; no import of Google name | Optional; visible in authenticated lookup and new-registration admin directory; until changed/deleted | Collection: yes when supplied. Distinguish shared name from a private local nickname |
| Authentication data | Password verifier and account credentials in [AuthService](../relay/src/main/java/app/vanishr/relay/AuthService.java); ID-token validation in [GoogleAuth](../relay/src/main/java/app/vanishr/relay/GoogleAuth.java) | Password or Google authentication; enrollment/challenge 5 minutes, access 1 hour, rotating renewal up to 30 days; durable verifier/subject until deletion | Map to Console categories and security/account purposes. Password is transiently processed over TLS; do not call it "never sent." No Google access/refresh token, email, name or photo retained |
| Device or other IDs | Random device UUID, public identity/prekeys, session routing, FCM token / Firebase installation data | Device registration required; push conditional on enabled/configured notifications and permission. Relay FCM registration 24 hours per registration; provider retention separate | Collection: yes for app/device identifiers. Review exact pinned Firebase SDK disclosure and installation/network data; do not omit because there is no advertising ID |
| App activity / interactions and relationship metadata | Direct routing, group membership, presence audiences, Online/Typing/Last seen in [Presence](../relay/src/main/java/app/vanishr/relay/Presence.java), [GroupDirectory](../relay/src/main/java/app/vanishr/relay/GroupDirectory.java); from 0.5.8 the automatic official-admin chat is also in each side's presence audience | Groups/presence used as features; membership durable, online 12 seconds, typing 5 seconds, latest activity/audience 24 hours | Assess app interactions / other actions / User IDs and contact relationships. Not app analytics, but still personal metadata sent off device |
| Messages: other in-app messages | Client-encrypted direct/group content in [ChatEngine](../android/app/src/main/java/app/vanishr/android/ChatEngine.java) and [GroupChat](../android/app/src/main/java/app/vanishr/android/GroupChat.java); opaque relay delivery | User chooses to send; view once or 1/6/24 hours; relay deadline no more than 24 hours | Review the exact end-to-end-encryption exception, not a blanket "No." Admin is an actual recipient of its own conversations. Other routing/account data is not exempt because content is encrypted |
| Contacts / social relationships | Manually added account identifiers and relay-visible delivery/membership graph; no phone address-book upload | Contacts/groups are chosen features; local nicknames stay encrypted on the client | Inspect current Console definitions for Contacts and User IDs/other interactions. Do not state that "no READ_CONTACTS permission" means no relationship data is processed |
| Contacts: opt-in encrypted backup (0.5.7 direct-download APK; not in any Play build) | `account_backups` blob from [AccountBackup](../android/app/src/main/java/app/vanishr/android/AccountBackup.java) sealed by [BackupCipher](../client-core/src/main/java/app/vanishr/crypto/BackupCipher.java): verified contacts' IDs, usernames, public identities and private nicknames; the relay stores ciphertext and never the key | Optional and off by default; refreshed at most daily while on; at most 512 KiB; expires 90 days after the last upload; removed on turn-off and with the account | Decide with Google's current collection and end-to-end-encryption definitions whether this counts as collected, since the developer holds ciphertext it cannot read. The public privacy and deletion text already mention it; do not describe it as a message or photo backup |
| Safety reports / other user-generated content or app activity | Metadata-only reporter/target/report IDs, reason and optional message/group IDs; in-app safety UI in [MainActivity](../android/app/src/main/java/app/vanishr/android/MainActivity.java) | Optional; at most 30 days from submission, removed when either reporter or target account is deleted. Pinned-admin deletion clears the undeliverable queue; no post-deletion safety-report exception | Confirm final backend fields and classification; purpose is fraud prevention, security and compliance / app functionality. No message body or image evidence. New reports return 503 when no enabled pinned admin exists |
| Account deletion confirmation / User IDs and operation metadata | [DeletionReceipts](../relay/src/main/java/app/vanishr/relay/DeletionReceipts.java) stores proof SHA-256 digest, original random UUID, PENDING/DELETED state and creation/expiry times; recover deletion completion without retained account credentials | Created for the proof-based deletion flow; durable in SQL across account deletion and Redis reset. Fixed 24-hour lifetime from creation; no extension on checks/retries. Access expires at the deadline; every-minute purge while service runs | Disclose for account management/security and lost-response recovery. Pseudonymous is not anonymous; this is not ephemeral processing or a retained safety report. No plaintext proof, name, login credential, Google subject or content in this receipt |
| Personal info: Email address / support correspondence | External mail request to the operator, including sender address and voluntarily supplied identifiers | Optional email channel; no automatic mailbox TTL in app code | Distinguish external support correspondence from Google sign-in (which does not store email). Determine Console scope and actual mailbox retention/provider handling; do not assert "we never receive email addresses" |
| Network/operational data; possible diagnostics/location depending on use | Relay, Google/FCM and hosting connections expose IP/time/device/network metadata; [AppUpdates](../android/app/src/main/java/app/vanishr/android/AppUpdates.java) contacts static host without account tokens/IDs; from 0.6.2 [RemoteSettings](../android/app/src/main/java/app/vanishr/android/RemoteSettings.java) does the same for a signed settings file, **in the Google Play build too** (at most daily while the app is open; no account tokens, cookies or identifiers; the static host sees IP and request time); from 0.6.3 the same kind of request fetches one more signed file (the official admin's identity certificate), only when the app finds that identity does not match the built-in one and at most every ten minutes | Necessary connection processing; operational/provider retention requires verification | Verify actual hosting/logging/SDK processing. Declare approximate location if IP is used to derive it; do not infer location collection solely from IP transit or claim all provider diagnostics are absent. **Before submitting the 0.6.2 bundle, re-read the Data safety form and the privacy-policy link for this new request from the Play build; the public privacy page was updated to name it** |
| Website analytics (separate) | [site.js](../download/site.js) loads GA4 only after consent on the public site; page visits and allowlisted downloads, no app data | Optional; browser consent and analytics cookies at most 180 days; hosting metadata is independent | Not an app Analytics SDK. Keep this distinct from the app form, review browser-opened website scope, and verify configured GA4 retention/settings separately |

### Cross-cutting draft answers

- **Ads:** `true` from 0.8.0, which shows Google AdMob ads (see the IRL checklist below). Website analytics remains separate and is
  not part of the Android app.
- **Encryption in transit:** HTTPS/WSS and official libsignal are implemented
  paths, not evidence that every final SDK/configuration was inspected. Verify
  all release network flows before selecting Yes. No cleartext fallback.
- **Sharing:** assess service-provider and intentional user-transfer exceptions
  against Google's definitions. Do not blindly select "not shared" because the
  relay is opaque, especially for automatic admin photo access.
- **Ephemeral processing:** in-memory Redis or a TTL does not automatically
  satisfy Google's definition; 24-hour queues, rotating auth state and 30-day
  reports must be considered separately. Provider records may outlive relay TTLs.
- **Deletion offered:** the public request path is email; complete and verify
  its operator handling and the in-app/backend path before finalizing answers.
  Account deletion removes reports submitted by or targeting the account;
  disclose the fixed 24-hour minimal confirmation receipt, UUID-only admin
  reservation and other deletion limits, not a safety-report retention
  exception. Distinguish initial fresh account-only authentication from
  proof-based status/retry, pending `DELETING` state and explicit `DELETED`
  confirmation matching the original UUID.
- **Independent security review:** do not select or advertise a certification
  or independent-review badge based on unit/emulator tests.

## Signing, packaging and distribution

- [x] [build.gradle](../android/app/build.gradle) defines the candidate as
  `0.4.8` / `28` and supports `-PplayStore=true` (default `false`).
  [MainActivity](../android/app/src/main/java/app/vanishr/android/MainActivity.java)
  uses that flag to skip external APK-feed checks and prompts; the manual update
  action opens the Google Play URL for `app.vanishr.android` instead.
- [x] [package-apk.ps1](../scripts/package-apk.ps1) accepts `-Bundle -PlayStore`,
  passes the Play flag to Gradle and selects the release AAB task. `-PlayStore`
  requires `-Bundle`; **`-Bundle` alone does not enable Play update behavior**.
  No signing or packaging command was run by the website documentation task.
- [x] [prepare-download.ps1](../scripts/prepare-download.ps1) includes this
  document and the [Terms](../download/terms/) and
  [deletion](../download/delete-account/) template directories in its source
  archive allowlist. Verify the actual generated archive when packaging; this
  does not alter the immutable 0.4.5 source archive.
- [ ] Confirm candidate `app.vanishr.android`, version **0.4.8 / 28**, target SDK
  and release manifest from [build.gradle](../android/app/build.gradle) and the
  final signed AAB, not from a debug/QA build. Packaging is a separate workstream.
- [ ] The original/current sideload signing certificate SHA-256 is
  `c78586ebe29b1faaf3e828a3928366eb71c560461793ed856608e0eddbc5924c`.
  It is the current local signing/upload identity, not proof of which app
  signing certificate Play will use. Never put keystores or passwords in docs,
  fixtures, screenshots or the static distribution.
- [ ] The account holder chooses/configures **Play App Signing**. An upload
  certificate authenticates uploads; Google signs delivered APKs with the app
  signing certificate, which may differ. Record the actual public SHA-1/SHA-256
  certificate fingerprints from Console after enrollment.
- [ ] Register the actual **Play app signing** package/certificate identity
  with the Google Android OAuth client and Firebase, alongside needed sideload
  identities. Upload-key registration alone may not authenticate Play-installed
  builds. Recheck the Web OAuth audience, Android authorized clients and real
  Google/FCM behavior using synthetic accounts. No cloud change is authorized
  merely by this checklist.
  *Status (2026-10-18): the app-signing key in use is registered (Android OAuth client and relay
  allow-list); real Google sign-in and FCM behavior on a Play install have not been re-checked, so
  this stays unchecked.*
- [ ] Plan sideload compatibility before choosing the app signing key. A
  different signer without a supported, verified lineage may not update the
  existing sideload installation. Do not recommend uninstalling to "fix" this:
  uninstall destroys local keys/chats. Test an approved in-place upgrade and
  document any unavoidable incompatibility.
- [ ] Verify the final Play artifact was built with both packaging switches:
  automatic/manual update checks must not fetch the APK feed or show a sideload
  prompt, and the manual action must open the correct Google Play listing.
  Verify sideload update behavior separately with the default flag. The Play
  URL constant is not evidence of an approved or publicly available listing.
  Keep the sideload feed accurate and candidate artifacts separate from
  immutable 0.4.5 evidence.
- [ ] Validate the AAB, ABI/native libraries, target API and page-size/device
  requirements for the actual submission date using existing packaging tools.
  Keep matching source/notices and licensing review aligned with the artifact.

## Listing, reviewer access and account-holder declarations

- [ ] Supply correct support details and developer identity through the
  Console's actual verified account; this doc does not invent an entity/address.
- [ ] Provide reviewer **App access** instructions with working isolated test
  fixtures, safe credentials through Console only, availability and step-by-step
  access to sign-in, verified contacts, groups, policy acceptance, deletion,
  blocking and reporting. Never commit reviewer credentials or real user data.
- [ ] Google sign-in is currently limited to approved test accounts. Ensure
  reviewers can use an approved flow without unplanned provider restrictions;
  a screen saying "Google login" is not evidence reviewers can authenticate.
- [ ] The official human admin is shown as **IRL / @irl** (renamed from Vanishr / @vanishr on 2026-12-27) and is trusted
  only through the signed pin. Do not modify production admin identity or waive
  independent verification for ordinary contacts to make review easier.
- [ ] Decide the actual target audience/age groups, category, countries and
  access restrictions. Do not guess 18+, "all ages," or a child-directed answer
  from a codebase with no validated age process. Review Families obligations if
  relevant.
- [ ] Answer ads (Yes from 0.8.0), content rating, user-generated content,
  social/communication features, App access, Data safety, account deletion,
  photo/video and foreground-service declarations based on the submitted app.
- [ ] Assess Child Safety Standards applicability, including Google's current
  Anonymous/Random Chat and Social/Dating scope; do not infer exemption simply
  from intended age or a category label. Publish the standards regardless.
  Designate a real capable child-safety contact in Console; the public mailbox
  is `richardhenryjames64@gmail.com`. Establish appropriate authority escalation.
- [ ] If the personal developer account was created after 13 November 2023,
  check the applicable production-access testing requirement. The retrieved
  guidance requires at least **12 testers continuously opted in for 14 days**
  in a closed test, followed by a production-access application. Recheck the
  Console/current policy; don't fabricate tester activity or claim production
  access just because the minimum interval elapsed.
- [ ] Run pre-launch/testing tracks, resolve device and policy feedback, then
  have the account holder review every declaration. No upload, publish, commit,
  deployment or live-account action is part of this website task.

## Listing screenshots (0.7.0)

The phone screenshots for the listing, and the pictures on the home page of the website, are **real screens of the app**, made by a
test, not drawn by hand. They hold made-up people and messages; the photos in them are pictures that the test draws itself (a sunset,
the sea, a forest, a night sky), not anybody's photographs. Nothing of a real account is on them.

- **How they are made.** `ScreenFlowTest#storeListingScreenshots` (in `androidTest`) is skipped unless the instrumentation is given
  `storeShots=<folder name>`. On the dedicated `Vanishr_Security_Test` emulator it creates seven contacts, a group of four, messages
  with a quoted reply, reactions, a view-once photo and an album of six photos, and one person who is not yet a contact, and then takes
  screenshots of the running QA build with `UiAutomation.takeScreenshot()`, status bar included.
  [make-store-screenshots.ps1](../scripts/make-store-screenshots.ps1) runs it: it only accepts that emulator, gives it a temporary
  screen lock that it clears again, sets the status bar to a clock, full Wi-Fi and battery and no notification icons (the emulator draws its
  mobile connection as "3G", so that icon is left out), and puts the screen size back afterwards.
- **The privacy protection stays on in the app that is shipped.** The app keeps every window of its own out of screenshots
  (`FLAG_SECURE`), so a screenshot taken from outside is black. The test takes that flag off the windows of **its own process** in the QA
  build, for these captures only. The release app, the code of the app and its protections are not touched; this follows the rule not to
  disable the shipping app's privacy protections for marketing.
- **Two sizes.** The emulator's own screen is 1080 x 2400 (20:9, the shape of a current phone). Google Play does not take that:
  the long side of a screenshot may be at most twice the short side, and it recommends 1080 x 1920 (9:16; at least four screenshots
  of at least 1080 pixels are needed to be considered for featuring). So the same screens are made twice: at 1080 x 2400 (these are for putting into
  a phone frame, and the website images are made from them) and, with `wm size 1080x1920`, at 1080 x 1920 (these can be uploaded as they are). A shorter screen
  holds fewer messages, so the second pass makes only the newest few of a chat (`-Keep aarav:3,maya:3,noah:2,group:5`) instead of
  showing a bubble cut off at the top.
- **The files** (session artifacts, not committed): `.tools\play-store-0.7.0\screenshots\upload-1080x1920\` and
  `...\frame-ready-1080x2400\`, eight PNGs each, 24-bit RGB without alpha (colour type 2, checked), each well under 8 MB, named in the
  order to upload them, with the suggested alt text (140 characters at most, which the Console accepts) in `alt-text.txt`:

  | File | Screen |
  | --- | --- |
  | `01-private-chat.png` | A private chat: a photo, reactions, each message with its deadline (the 2400 version also shows a quoted reply) |
  | `02-disappearing-messages.png` | View once, 12 hours or 24 hours |
  | `03-photos-and-albums.png` | An album of six photos as four tiles with +3 (the 2400 version also shows a view-once photo) |
  | `04-message-actions.png` | The reaction bar and the menu on a pressed message |
  | `05-emoji.png` | The emoji panel and emoji sent on their own, drawn large |
  | `06-group-chat.png` | An invite-only group, the sender named on each incoming message |
  | `07-verify-contact.png` | Comparing the safety number before adding a contact |
  | `08-chat-list.png` | The chat list: a group, unread counts and a muted chat |

- **Before a picture is changed.** Google asks that screenshots show the app as it is and advises against device frames. A picture
  that is put in a frame, or redrawn, must be looked at again: no text, button or screen of the app may have been changed.
  The website uses the same screens in `download/assets/app-*.png`: `.\scripts\prepare-site-assets.ps1` scales the 1080 x 2400 captures to
  540 x 1200 and draws the boards (`app-overview.jpg`, `app-overview-mobile.jpg`, `social.jpg`).
- **What this does not show.** The screens are from an Android 16 emulator (Pixel 7 profile), not from a physical phone, and they show
  made-up data. They are not evidence that the app was reviewed by Google, and the listing's feature graphic (1024 x 500) and the 512 px icon are
  separate files that this does not make.

## Local website validation and release boundary

Use a **new session-artifact stage**, never overwrite a prior audited release.
The renderer requires an existing `updates.json` and its matching versioned APK.
For a complete static link check, copy only the already-audited public APK,
feed, application source archive, libsignal source, license and notices from the
local 0.4.5 stage, verifying them against that release's distribution audit.
Run [render-website.ps1](../scripts/render-website.ps1) with `-Stage` pointing to
the new directory, not the immutable source stage.

- [x] Confirm six rendered pages with no unresolved placeholders, correct
  0.4.5 download links and a clear 0.4.7 candidate-controls notice.
- [x] Parse the HTML/JSON-LD, verify local links/fragments/assets, all navigation
  menus, sitemap coverage, canonical URLs and mobile layout. The static redirect
  configuration and local emulation passed; deployed Vercel behavior is untested.
- [x] Confirm CSP is still restrictive (`form-action 'none'`, no inline
  executable scripts or forms), JSON-LD hashes match, and no new third-party
  scripts, trackers or remote fonts were added.
- [x] Compare consent analytics code/settings with the baseline; keep
  `privacy/#analytics` and Cookie settings working on every page. No consent
  must mean no Google Analytics requests. The loopback browser test made no
  external page requests; production analytics was not contacted or tested.
- [x] Check mailto recipient/subjects without actually sending mail. No
  sensitive body prefill and no public GitHub personal-info request.
- [x] Rehash the original public release inputs after rendering to demonstrate
  they were not modified. Record local evidence separately from deployment and
  app/backend test claims.

Local evidence on 2 October 2026: a new session-only 0.4.5 stage rendered six
pages / 31 allowlisted files from hash-verified public artifacts. Static checks
covered 280 local links/assets, 18 navigation menus, six JSON-LD/CSP hashes,
all sitemap/llms routes and mail recipients/subjects. The existing analytics
JavaScript, public analytics settings and website hosting/analytics/choice
policy sections were unchanged. Installed Edge, using an isolated temporary
profile and loopback-only page requests, completed 24 page/viewport checks at
320, 360, 800 and 1440 pixels: no horizontal overflow or console errors; Cookie
settings/No thanks worked. Screenshots and machine-readable results are session
artifacts, not production evidence. No app, relay, provider, mailbox, live
account or store-submission behavior was validated by those website checks.

## IRL: random chat and Nearby (0.8.0)

Release 0.8.0 / code 57 renames the app **IRL: Random Chat Nearby** and adds opt-in random chat and Nearby for adults. Google treats an
app that connects people it does not know, or lets people communicate anonymously, as needing age restriction and child-safety controls,
so the listing, the declarations and the app have to say the same thing. The research behind these choices (title search terms, location
rules, child-safety and data-safety requirements) is summarised in the [threat model](THREAT-MODEL.md#nearby-people-080); what follows is
the checklist and the exact text.

### Console status (2026-12-27)

Done and saved in Play Console: release with bundle 57 (replaces 56; not sent for review), Advertising ID (yes), Ads (yes),
Target audience (18 and over, minors restricted) and Data safety (imported from a CSV built on Play's own export template: approximate
location, crash logs, diagnostics, app interactions and device IDs shared with Google for ads; name, user IDs, interests/status and
direct messages to the official account collected; encrypted in transit; deletion URL set).
Still open: finish the content rating questionnaire (started: Social; dating, public nudity and public violence all No; the remaining
questions were not reached), set the category to Social and the developer website, delete the old en-IN listing, trader status, then
send for review. The console page stopped painting in the automation window, so these were not done.

### What to change in Play Console

- [ ] **Release:** a new release of `irl-0.8.0-57.aab` (code 57) with the release notes below. The Play build has no admin remote-photos
  feature and no gallery permissions (`src/play/AndroidManifest.xml`); chat photos use the system photo picker, so nothing about photo
  access is declared. The relay with migration V16 must be published
  first (done 2026-12-27), or random chat shows "cannot connect" for everyone.
- [ ] **App category:** Social (was Communication). A Social app falls under the Child Safety Standards policy.
- [ ] **Target audience and content:** target age group **18 and over only**; do not tick any younger group; the app does not appeal to
  children. Under *Policy and programs > App content > Target audience*, use Play's **restrict minor access** control (Google's tools to block
  minors) because the core of the app is now meeting people one does not know.
- [ ] **Child Safety Standards:** published standards URL `https://vanishr-download.vercel.app/terms/#child-safety` (names the app, states
  the CSAE/CSAM prohibition, lists the in-app report path and the contact); in-app mechanism for feedback = Report and Block in every chat,
  random chat and Nearby, and the support email; a named point of contact (the owner); declare that CSAM is acted on in line with the
  published standards and the law. **Publish the updated website first**, so that the URL and the privacy policy describe random chat.
- [ ] **Data safety** (a legal declaration made by the account holder; do not submit it without their yes):
  - Location, **approximate location**: collected, optional (Nearby is off until chosen), not shared with third parties, encrypted in transit,
    purpose *App functionality* (and *Personalization* for the list), users can request deletion (the Nearby profile can be deleted in the app, and the
    account on the web). The app never asks for precise location.
  - Personal info: **User IDs** (account ID, username, nickname), **Name** (the optional shared display name and the discovery nickname);
    **Other info** for the interests and the "up for" status (Google has no separate interests type).
  - **No** date of birth is collected (it is checked on the phone and not stored); do not declare it.
  - Messages are end-to-end encrypted and not readable by the developer, so message content is not declared as collected; a report contains
    identifiers and a reason only.
  - Replace the earlier "no data collected" answer: that was not right even before Nearby (accounts, device IDs and routing metadata exist).
- [ ] **Permissions declaration:** `ACCESS_COARSE_LOCATION` is foreground-only and needs no special declaration form (no background or precise
  location). The in-app disclosure (the page "Use your approximate location?") appears before Android's own prompt and has a "Choose a city
  instead" alternative, as Play requires for location.
- [ ] **Content rating:** redo the questionnaire (user-generated content, communication between users including strangers, shares user
  location, no sexual content produced by the app); expect a mature rating.
- [ ] **Ads:** **yes** (Google AdMob; app ID `ca-app-pub-2225161543339119~9039999492`, banner, interstitial and native units in
  [Ads.java](../android/app/src/main/java/app/vanishr/android/Ads.java)). **Advertising ID:** yes, for advertising or marketing, analytics and
  fraud prevention. **Store settings:** developer website `https://vanishr-download.vercel.app`, where AdMob reads `app-ads.txt`.
  **Data safety also** declares what Google documents the Mobile Ads SDK collects and shares for advertising, analytics and fraud
  prevention ([AdMob disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure)): approximate location (from
  the IP address), app interactions, crash logs and diagnostics, and device or other IDs (advertising ID, app set ID).
  **Account deletion:** unchanged URL, and the pages now list the random chat and Nearby data it removes.
- [ ] **Store listing**, English (United States), and **Hindi (hi-IN)** as below, with the graphics described under *Graphics*.

### Store listing text (English)

- **App name (23):** `IRL: Random Chat Nearby`
- **Short description (80):** `Random chat with strangers, make friends nearby. Private chats vanish. 18+ only.`
- **Full description:**

```
IRL is where adults (18+) meet new people: random chat with strangers, and friends nearby. Then keep talking privately, with messages that vanish.

RANDOM CHAT
• Get paired with someone new who is searching right now.
• People who share your interests come first: music, cricket, movies, gaming, travel, food and more.
• Strangers see only your nickname, never your username.
• Like them? Both tap Keep and you stay friends. Not your vibe? Tap Next.

MAKE FRIENDS NEARBY
• See people in your area who share your interests, on a radar and a list.
• See what they are up for right now: chai, coffee, a walk, a movie, studying together and more.
• Say hi. A chat opens only when you both say hi, so nobody can message you out of the blue.
• Choose a city instead of sharing your location, hide yourself, or delete your Nearby profile at any time.

PRIVATE CHATS THAT VANISH
• Messages and photos are end-to-end encrypted.
• Choose how long they last: view once, 12 hours or 24 hours.
• Photos from random chat strangers are not accepted until you both tap Keep.
• Invite-only private groups of up to 200 people.

YOUR LOCATION STAYS APPROXIMATE
• IRL asks only for approximate location, and only while Nearby is open.
• Your phone turns it into a square about 5 km wide, and only that square is sent. Your exact location never leaves your phone.

SAFETY FIRST
• Random chat and Nearby are for adults only (18+).
• Report or block anyone in a tap. A report carries account IDs and a reason, not your chats.
• Nobody is verified. Never send money or share where you live, meet only in public places and tell a friend.

The random chat and Nearby screens are in English and Hindi.

Disappearing messages are not DRM: a person can still photograph what they see. IRL (formerly Vanishr) is open-source development software and has not been independently security audited. No advertising in your conversations.
```

- **Release notes (en-US):** `New: random chat (18+) with shared interests first. Tap Keep to stay friends, or Next. Make friends nearby: see who's around and say hi. New name and look: IRL, formerly Vanishr. Private, encrypted chats that vanish.`

### Store listing text (Hindi, hi-IN)

- **App name (28):** `IRL: रैंडम चैट, आस-पास दोस्त`
- **Short description (74):** `अनजान लोगों से रैंडम चैट करें, आस-पास दोस्त बनाएं। गायब होने वाली चैट। 18+`
- **Full description:**

```
IRL पर 18 साल या उससे ज़्यादा उम्र के लोग नए लोगों से मिलते हैं: अनजान लोगों से रैंडम चैट और आस-पास के दोस्त। फिर प्राइवेट चैट, जिसमें मैसेज अपने आप मिट जाते हैं।

रैंडम चैट
• अभी खोज रहे किसी नए व्यक्ति से जुड़ें।
• जिनकी पसंद आपसे मिलती है, वे पहले: संगीत, क्रिकेट, फ़िल्में, गेमिंग, घूमना, खाना और भी।
• अनजान लोगों को सिर्फ़ आपका निकनेम दिखता है, यूज़रनेम कभी नहीं।
• पसंद आए तो दोनों 'रखें' दबाएं और दोस्त बने रहें। नहीं तो 'अगला' दबाएं।

आस-पास नए दोस्त बनाएं
• अपने इलाके के उन लोगों को रडार और लिस्ट में देखें जिनके शौक आपसे मिलते हैं।
• देखें कि अभी कौन किसके मूड में है: चाय, कॉफ़ी, सैर, फ़िल्म, साथ में पढ़ाई और बहुत कुछ।
• हाय बोलें। चैट तभी खुलती है जब आप दोनों हाय बोलें, इसलिए कोई अचानक आपको मैसेज नहीं कर सकता।
• लोकेशन देने के बजाय शहर चुनें, खुद को छिपाएं, या जब चाहें आस-पास की अपनी प्रोफ़ाइल मिटा दें।

प्राइवेट चैट जो मिट जाती हैं
• मैसेज और फ़ोटो एंड-टू-एंड एन्क्रिप्टेड हैं।
• तय करें कि मैसेज कितनी देर रहे: एक बार देखने तक, 12 घंटे या 24 घंटे।
• रैंडम चैट में अनजान लोगों की फ़ोटो तब तक नहीं आती जब तक दोनों 'रखें' न दबाएं।
• सिर्फ़ न्योते पर चलने वाले प्राइवेट ग्रुप, 200 लोगों तक।

आपकी लोकेशन अनुमानित ही रहती है
• IRL सिर्फ़ अनुमानित लोकेशन माँगता है, वह भी तभी जब आस-पास खुला हो।
• आपका फ़ोन उसे करीब 5 किमी चौड़े एक वर्ग में बदल देता है और सिर्फ़ वही वर्ग भेजा जाता है। आपकी सटीक लोकेशन फ़ोन से बाहर नहीं जाती।

सुरक्षा
• रैंडम चैट और आस-पास सिर्फ़ वयस्कों (18+) के लिए हैं।
• किसी को भी एक टैप में रिपोर्ट या ब्लॉक करें। रिपोर्ट में अकाउंट आईडी और वजह जाती है, आपकी चैट नहीं।
• किसी की पहचान जाँची हुई नहीं है। पैसे न भेजें, अपना पता न बताएं, सार्वजनिक जगह पर ही मिलें और किसी दोस्त को बता दें।

रैंडम चैट और आस-पास की स्क्रीन हिंदी और अंग्रेज़ी में हैं।

ज़रूरी बात
गायब होने वाले मैसेज DRM नहीं हैं: कोई फ़ोटो खींच सकता है। IRL (पहले Vanishr) ओपन-सोर्स डेवलपमेंट सॉफ़्टवेयर है और इसका स्वतंत्र सुरक्षा ऑडिट नहीं हुआ है। आपकी चैट के अंदर कोई विज्ञापन नहीं आता।
```

- **Release notes (hi-IN):** `नया: रैंडम चैट (18+), पसंद मिलने वाले पहले। 'रखें' दबाकर दोस्त बनें या 'अगला'। आस-पास दोस्त बनाएं: देखें कौन पास में है और हाय बोलें। नया नाम और रूप: IRL (पहले Vanishr)। गायब होने वाली प्राइवेट चैट।`

### Graphics

All files are under `.tools\play-store-0.8.0\upload\` (session artifacts, not committed):

- `graphics\irl-icon-512.png` (32-bit, the launcher artwork) and `graphics\irl-feature-en.png` / `irl-feature-hi.png` (1024 x 500, no alpha).
- `phone-en\irl-phone-en-01..08.png` and `phone-hi\irl-phone-hi-01..08.png` (1080 x 1920): eight panels cut from one continuous canvas, so
  the strip scrolls as one picture. Each holds a real screen of the app (only cropped, scaled and placed), a caption under 20% of the height
  and a few 3D decorations (generated art). Order: random chat, Nearby radar, say hi, interests and rules, vanishing chats, photos, groups,
  home.
- `tablet-7\irl-tab7-01..08-*.png` (1080 x 1920) and `tablet-10\irl-tab10-01..08-*.png` (1440 x 2560): the same continuous backdrop with no
  added text, as Google asks for large screens; each panel shows a real tablet screen (cropped to the app's column), some with a second real
  sheet over it.

The captures come from `ScreenFlowTest#storeListingScreenshots`, which now also answers the random chat and Nearby calls with made-up
people: `.\scripts\make-store-screenshots.ps1 -Name irl` (and `-Name irl-hi -Locale hi-IN`, `-Name tab10 -Size 1440x2560 -Density 288`,
`-Name tab7 -Size 1080x1920 -Density 288`). The panels and feature graphic are composed by `.tools\play-store-0.8.0\compose\compose.js`
(headless Chromium through `playwright-core`; `node compose.js tablet` renders only the tablet sets).

## Official guidance consulted

Google can change policy and Console requirements. Re-read the current full
policies (not only summaries) at submission time.

- [Age-restricted content and functionality (apps that connect strangers must block minors)](https://support.google.com/googleplay/android-developer/answer/16302250)
- [Metadata: title of 30 characters or fewer, no promotional text](https://support.google.com/googleplay/android-developer/answer/9898842)
- [User Data: privacy, prominent disclosure and consent](https://support.google.com/googleplay/android-developer/answer/10144311)
- [Account deletion requirements, including an external email request path](https://support.google.com/googleplay/android-developer/answer/13327111)
- [Data safety definitions and developer responsibility](https://support.google.com/googleplay/android-developer/answer/10787469)
- [Sensitive permissions and minimum-scope photo alternatives](https://support.google.com/googleplay/android-developer/answer/16558241)
- [Foreground-service declarations and demonstration requirements](https://support.google.com/googleplay/android-developer/answer/13392821)
- [Child Safety Standards and required public standards/contact](https://support.google.com/googleplay/android-developer/answer/14747720)
- [Play App Signing and API-provider certificates](https://developer.android.com/studio/publish/app-signing)
- [Firebase Android SDK Data safety disclosure](https://firebase.google.com/docs/android/play-data-disclosure)
- [Personal-account testing and production access](https://support.google.com/googleplay/android-developer/answer/14151465)
