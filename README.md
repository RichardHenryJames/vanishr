# IRL Around

**Find your people. Discover your city. Make real plans.** A social discovery app for Indian cities (Bengaluru, Mumbai, Delhi NCR, Hyderabad, Pune, Chennai, Kolkata, Ahmedabad; more can be added without code):
events and places on a feed and a map, "I'm going" and who else is going, Squad Plans with voting, communities and chat. In development; nothing described here is deployed yet.

| Part | Where |
|---|---|
| Platform API (Java 21, Spring, PostgreSQL + PostGIS), hosted by the relay or standalone | [irl-api/](irl-api), contract in [docs/irl/API.md](docs/irl/API.md) |
| Web app (Next.js) | [apps/web/](apps/web) |
| Mobile app (Expo, iOS and Android, over-the-air updates) | [apps/mobile/](apps/mobile) |
| Shared types, API client and design tokens | [packages/shared/](packages/shared) |
| Brand assets | [brand/](brand), [docs/irl/BRAND.md](docs/irl/BRAND.md) |
| Architecture, plan, status | [ARCHITECTURE.md](ARCHITECTURE.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), [BUILD_PROGRESS.md](BUILD_PROGRESS.md) |
| Costs and Azure | [docs/irl/COSTS.md](docs/irl/COSTS.md), [docs/irl/AZURE.md](docs/irl/AZURE.md) |
| Legal drafts and store listings | [docs/irl/legal/](docs/irl/legal), [docs/irl/store/](docs/irl/store) |

The private chat product below is the previous app and keeps working; its Android client ([android/](android)) is frozen.

---

# IRL: Random Chat Nearby (formerly Vanishr)

Android-first random chat, friends nearby, and direct and private-group disappearing chat. The signed client encrypts text and
images before upload; a Java 21 / Spring Boot relay handles only ciphertext and
minimal delivery metadata. **Development foundation, not an audited production
messenger. Do not use it for real sensitive conversations yet.**

## Hosted Development Build

Download the currently published signed Android APK, matching application/libsignal source and
license notices at **https://vanishr-download.vercel.app**.
The public [update feed](https://vanishr-download.vercel.app/updates.json), not
the latest Git version, determines which release users can download and discover.

Release **0.8.0/code 57** renames Vanishr **IRL: Random Chat Nearby** (violet look, new icon; the package name, domain and repository are
unchanged) and lets adults who choose it **chat with strangers** and **make friends nearby**. *Random chat* asks for a date of birth
(checked on the phone and not kept) and a nickname, pairs people who are searching at the same moment (shared interests first), and drops
the chat when either side leaves unless both tap *Keep*; strangers cannot send photos. *Nearby* explains what location is used before
Android asks for it (approximate only, only while the sheet is open; a city can be chosen instead), and then shows a radar and a list of
people in the same area with their interests, how far they are (rounded to about 10, 25, 50 or 100 km) and what they are up for right now
(chai, a walk, studying together, and so on, for two hours). A person says hi; when both have, a chat opens. Both kinds of new contact are
marked "not verified yet" and get no groups, profile photos or presence until the person compares safety numbers, and there are Report and
Block everywhere. The new screens are in English and Hindi. **Relay: migrations V15 and V16 with `/nearby/*` and `/random/*` (required,
backward compatible for every earlier app).** The relay holds a coarse grid cell, nicknames, interests, hellos and short-lived pairings;
never coordinates or message text. New permission: `ACCESS_COARSE_LOCATION`. The in-app policy version changed, so everyone accepts the
terms again. See the [threat model](docs/THREAT-MODEL.md#nearby-people-080), the [API](docs/API.md) and the
[verification](docs/VERIFICATION.md#release-080--irl-random-chat-and-nearby-2026-12-27). The Play listing must declare approximate location,
restrict the audience to 18+ and complete the child-safety standards (see [PLAY-STORE.md](docs/PLAY-STORE.md#irl-random-chat-and-nearby-080)).
Emulator tests only.

**Ads (0.8.0).** The app shows Google AdMob ads: a banner under the chat list, one native ad among the people in Nearby and a full-screen
ad after random chat (not after the first chat, at most one every 90 seconds), never inside a conversation or on the sign-in, age, safety or
report screens. The ads SDK starts only once the chat list is shown, after Google's consent check (UMP), and receives nothing from chats or
the account; debug and QA builds use Google's test ad units ([Ads.java](android/app/src/main/java/app/vanishr/android/Ads.java)). The
website publishes `app-ads.txt`, and instrumented tests turn ads off. See [THREAT-MODEL.md](docs/THREAT-MODEL.md#ads-080).

Release **0.7.2/code 54** makes a long chat open at once. On the test emulator a chat that had run for two or three pages (157 messages, a window of
the newest 100) showed its first messages after 0.5 to 1.3 s and its whole window after 2.5 to 4.8 s, and opening it again did the same work again,
because the text of every message is sealed under its own Keystore key and each one costs a Keystore call (17 to 20 ms there). The app now keeps the
words of the messages it has drawn in memory (bounded, wiped when the app leaves the screen, never given back for a message that has expired or
been erased or for a contact who is blocked), reads the newest 14 text messages of the two chats likeliest to be opened next while the chat list is
on screen (nothing is marked read, nothing goes over the network), and draws a chat newest first in small stages. Measured the same way, the first
messages of a chat that was read ahead or opened before show after about 120 to 250 ms with no Keystore call for them, and its whole window after
about 1 s; a chat that is neither still decrypts its first screen (about 0.5 s there). **One security statement changed:** the newest messages of a
few chats that are not open are now decrypted into memory while the list is shown, in memory only, as described in the threat model. No relay
change, no new permission, nothing new on the wire. Emulator tests only: no physical phone, no hardware-backed Keystore measured, no Google Play
install. See the [threat model](docs/THREAT-MODEL.md#the-words-of-messages-kept-in-memory-and-a-chat-that-opens-at-once-072) and the
[verification](docs/VERIFICATION.md#release-072--a-chat-that-opens-at-once-a-startup-bar-that-keeps-flowing-and-a-dark-look-2026-11-20).

The same release also changes how the app looks. **The bar under the logo while the app opens now flows without stopping**: the Material bar
it replaces was seen to stop on a phone (why was not established), and the new one is drawn from the clock frame by frame, with no animator and
no pause between rounds, so it keeps flowing whatever the phone's animation settings are, a person's "remove animations" included (the emulator the
tests run on has its animations switched off and the test shows the bar being drawn again and again there; it was not seen on a physical phone).
**There is a dark theme**, chosen in My profile under *Theme* (System, Light or Dark). Until the person chooses, the app follows the phone's
dark mode, which is a change for phones that are in it: the app was always light before. The light look is unchanged, color for color (a
test holds every light color to its old value); the dark look is a second palette whose text and fills each reach a contrast of at least
4.5 to 1, checked by a JVM test. Seven screens and sheets (the chat list, the profile, a chat and four sheets) are measured to be dark by an emulator
test, and the rest were looked at in a run of the whole test class in the dark look; that every text and icon can be read on the dark page is something
that looking found faults in (two icons) and no test asserts for all of them. Choosing a look makes the screen again (the app opens its chat list, and
what was waiting to be sent is lost, as when the app is left), because every view takes its colors when it is built. Emulator only; the
website is unchanged. See the [verification](docs/VERIFICATION.md#release-072--a-chat-that-opens-at-once-a-startup-bar-that-keeps-flowing-and-a-dark-look-2026-11-20).

**The chat list was redrawn in the same release.** The chat with the newest message is first and shows the time of that message. A line under each name says
what is new, worked out from the stored message records alone ("2 new messages", "New photo", "New view-once message", or how far your own last message
got), never a word of a message, and a countdown shows in the last hour before a chat's next message vanishes. Chips (All, Unread with its count, Groups,
Muted) take the place of the funnel, the search opens from its icon, and a *New chat* button takes the place of the two toolbar buttons. A long press
chooses chats, and a bar acts on them: Pin (up to three), Mute, Mark as read or unread, and More (Clear chat, Remove contact, each asked about first). Rows glide
when the order changes and counts bounce, and none of that runs when the phone's animations are off. *Show details in the chat list* in My profile
turns the order, the times, the lines and the countdowns off and brings back the plain list by name. **Two things to know:** the list now shows more about
each chat on the screen than it did (which was active when, what kind its newest message is, when its next one vanishes), and *Mark as read* sends read
receipts for every new message at once, including photos and older messages that opening the chat would not have drawn yet. Pins and unread marks stay on the
phone, like a mute: never sent, not in the encrypted backup, removed with the chat.
Emulator tests only: no physical phone, no real finger, no screen reader in use. See the
[threat model](docs/THREAT-MODEL.md#the-chat-list-latest-activity-first-a-line-under-each-name-pins-marks-and-selection-072) and the
[verification](docs/VERIFICATION.md#release-072--a-chat-that-opens-at-once-a-startup-bar-that-keeps-flowing-and-a-dark-look-2026-11-20).

Release **0.7.1/code 53** makes the app feel faster, and what it changes is the protected store rather than the screens. On the test emulator the
whole store file was encrypted by the Android Keystore, which takes about a quarter of a second for each megabyte, at every save and again when
the app opened it: with 4 MB of pictures on the phone a reaction took about 3 s to be saved and an album of six photos about 19 s to arrive. The
file (now version 4) is encrypted inside the app under a random data key that only the Keystore wraps, and the photos of one sync are fetched up
to three at a time. Measured the same way, a save of the 4 MB store takes 40 ms instead of 1,030 ms, and six photos take 2.5 s to receive and
3.7 s to send instead of 18.8 s and 20.7 s. The release also carries the work on start-up (the logo with a progress bar), the light chat
wallpaper and the quicker return from a chat to the list, and a fix for messages that moved while a photo above them took its shape.
**An older build cannot read the new store file** (it fails closed and does not reset it), so a phone that has opened 0.7.1 cannot go back.
No relay change, no new permission, nothing new on the wire. **The direct-download APK and the website carry 0.7.1 since 2026-11-19** (Vercel deployment
`dpl_3QPNuseayzsE8WFME2psNihvmvnK`, public release verified); the Google Play bundle is built but not uploaded yet (the owner uploads it).
Emulator tests only: no physical phone, no hardware-backed Keystore measured, no Google Play install. See the
[threat model](docs/THREAT-MODEL.md#a-faster-protected-store-and-photos-fetched-together-071) and the
[verification](docs/VERIFICATION.md#release-071--a-faster-protected-store-and-photos-that-arrive-together-2026-11-19).

Release **0.7.0/code 52** brings photos and emoji closer to the messengers people already know. A photo that is not view-once is now drawn in
the chat as a small picture, and touching it opens it full screen as before; a view-once photo stays a row of text that opens only when
touched, and nothing is decoded or marked read until then. Up to six photos can be chosen at once and arrive as one album, drawn as a
square of up to four pictures with "+N" on the fourth when there are more (a send of several as view-once is one "View once" row per photo,
because each is opened on its own). The composer has an emoji panel that takes the keyboard's place; one to three emoji sent alone are
drawn large and without a bubble; and faces typed with keys (":)", ":D", "<3" and some twenty more) become their emoji when the next
space is typed, and one press of delete brings the face back. The pictures exist in memory only and are dropped when the app leaves the
screen. The album's place and the picture's size travel inside the encrypted message, so an earlier app shows the photos one after the
other as it always did. **The direct-download APK and the website carried 0.7.0 from 2026-11-15 until 0.7.1, above** (Vercel deployment
`dpl_9LXipderuJDMXhQG76SrNssNZncx`, public release verified); a Google Play bundle was built for the owner to upload.
No relay change, no new permission and no new network call. Emulator tests only: no physical phone, no
Google Play install. See the [threat model](docs/THREAT-MODEL.md#photos-in-the-chat-albums-emoji-and-typed-faces-070) and the
[verification](docs/VERIFICATION.md#release-070--photos-in-the-chat-albums-emoji-and-typed-faces-2026-11-15).

Release **0.6.10/code 51** makes the quote inside a reply behave as it does in other messengers: touching it goes to the message that was
quoted, brings it to the middle of the screen and tints its row for a moment (a message older than the ones loaded is looked for page by
page; one that is gone, or that belongs to another chat, says so and moves nothing). It also makes the 4,096-character limit of a
message say so, where text past it used to be dropped without a word, and its tests show that a long typed answer goes out and arrives
whole (only the quote is a short copy). **It was a Google Play bundle only:** its changes are part of 0.7.0, above, which is also the direct
download. No relay change, no new permission, no change to the wire and no change to any security rule.
Emulator tests only: no physical phone, no Google Play install. See the
[verification](docs/VERIFICATION.md#release-0610--touching-a-quote-goes-to-the-message-play-bundle-only-2026-11-14).

Release **0.6.9/code 50** gives Vanishr its new logo (two overlapping chat bubbles, a white one with three dots over a pale green
one, on green) in the launcher icon, the themed and status-bar icons and the app's header, and it carries the chat-list swipe
actions described next, so that it replaces both builds of 0.6.8. It is cut as a direct-download APK (the website's icon,
favicon, Apple icon and social image have the new logo too) and as a Google Play bundle that the owner uploads by hand together
with the 512 px listing icon. No relay change, no new permission and no change to any security rule; the logo files
are made from one picture by `scripts/prepare-brand-assets.ps1`. Emulator tests only: no physical phone, no Google Play install.
See the [verification](docs/VERIFICATION.md#release-069--the-new-logo-2026-11-14).

Release **0.6.8/code 49** makes the chat behave like the messengers people already know, and carries the identity of the
admin's current phone. Pressing and holding a message dims the chat, keeps the message where it was, floats the six reactions above
it and a menu below it (Reply, Forward, Copy, Edit, Info, Delete, and More… for somebody else's message); a reaction is drawn as a
small pill on the message; a reply quotes the earlier message in an accent-barred block that names whose words they are ("You" or the
contact); swiping a message to the right now replies to **your own** messages too (it only worked on received ones); and the contact's
Online / Last seen text under the name no longer blinks every few seconds. A reply to a message longer than 160 bytes could not be sent
before, and now can. There is no Star (it would keep a message past its deadline) and no "+" for more emoji (an older app refuses an
emoji outside the six and stops syncing at that message). Copy puts the text on Android's clipboard, outside the app's protection.
A chat in the list can be pulled sideways, as in a phone's chat list: to the right for **Mute** and **Clear chat**, to the left for
**Remove contact** and **Block user**. The row stays open until one is touched, and each that erases something asks first. Mute only
greys the chat's count and shows a bell-off icon: the phone's alert says just "New message" and cannot be silenced per chat. **These
swipe actions are in the Google Play bundle of 0.6.8 only**; the direct-download APK published earlier under 0.6.8 has the earlier
swipe, and the next direct release has the new one.
The built-in official-admin identity is now the certificate-sequence-3 one, the identity of the Google Play install. No relay change.
Emulator tests only: no physical phone, no Google Play install. See the
[threat model](docs/THREAT-MODEL.md#the-message-menu-quoted-replies-reactions-on-the-message-and-a-steadier-header-068) and
[verification](docs/VERIFICATION.md#release-068--the-message-menu-quoted-replies-reactions-on-the-message-swipes-on-own-messages-and-a-steadier-header-2026-11-13).

Release **0.6.6/code 47** lowers the minimum password length from 16 to 12 characters (12 to 64), and the official admin's
account now signs in with a username and password instead of Google. The Google account is not needed for the admin any more,
and no e-mail address of the admin is stored, shown or published anywhere (the relay only ever received Google's opaque account
id). A phone that already holds the admin's keys signs out and back in with the password and keeps the same device and keys, so
contacts see no identity change. The relay was updated first (it enforces the length), which also installed the multi-device
schema (V14) that had been held back; no app uses it yet. An app older than 0.6.6 still asks for 16 characters. Emulator and relay
tests only; no physical phone. See the
[threat model](docs/THREAT-MODEL.md#password-length-of-12-and-the-admins-move-from-google-to-a-password-066) and
[verification](docs/VERIFICATION.md#release-066--passwords-of-12-characters-and-the-admin-account-without-google-2026-11-09).

Release **0.6.5/code 46** fixes the contact list on the official admin's phone and tidies the chat screen. When a contact
reinstalled Vanishr or changed phone, the admin's phone showed "Introduced identity changed; the saved identity was not
replaced", stopped introducing the other new accounts on the list and skipped that person's messages. A saved identity is
still never replaced silently, but now only that one contact is marked ("Identity changed. Tap to review"): its new
safety number is shown, and it is used only after you accept it. Messages are sent as **View once, 12 hours or 24 hours**
(one hour and six hours are gone; the default is 12 hours). Swipe a message to the right to reply, swipe a chat in the
list to the left to remove the contact (it asks first), and tap the name or picture at the top of a chat for the profile;
the "Account enrolled" row under the message field is gone (a shield after the name shows a verified contact). No relay
change. A phone that has not updated shows a 12-hour message as "24 hours", dated 12 hours earlier than it was sent.
Evidence is from an emulator only: no physical phone and no Google Play install was tested. See the
[threat model](docs/THREAT-MODEL.md#a-contacts-changed-identity-the-expiry-choices-and-the-swipe-gestures-065) and
[verification](docs/VERIFICATION.md#release-065--a-changed-contact-identity-is-reviewed-three-expiry-choices-swipes).

Release **0.6.3/code 44** fixes the red warning "Official admin identity changed, a revised app update
is required" that accounts saw after the official admin signed in on a new phone: every app pinned the old
phone's identity, so every app refused the new one, the owner's included. The new phone's identity is built
in, and a later phone change no longer needs a new app version. A small *signed admin certificate* on the
download site (`/ota/admin-identity.json`, signed with a separate ECDSA P-256 key kept off the website) is
fetched only when the relay shows an admin identity the app does not hold (at most every ten minutes), and
the app follows it only if the signature, the account and a rising sequence number check out. It moves the
pin's device and identity and replaces the saved official-admin chat with a fresh session (history stays),
and only with exactly the identity the pin now names; every other contact's changed identity is still
refused. From the moment the pin moves the old identity no longer counts as verified for anything, what was
still waiting to be sent to it (a message, a group key, a profile-photo revocation) is dropped, and a photo session already
running with it ends. Versions before 0.6.3 cannot follow a change. No relay change. Evidence is from an emulator and
tooling tests only: no physical phone and no Google Play install was tested. See
[changing the admin's phone](docs/DEPLOYMENT-GUIDE.md#changing-the-admins-phone), the
[threat model](docs/THREAT-MODEL.md#the-admin-changes-phone-063) and
[verification](docs/VERIFICATION.md#release-063--the-official-admin-changes-phone).

Release **0.6.2/code 43** adds a way to change a few things without a new app version, and
makes Google sign-in fixable for Google Play installs. A small *signed settings file* on the
download site (checked at most once a day while the app is open, in the direct-download and
the Google Play build alike) can show a short notice on the chat list, switch off sending
images, opening photos or creating groups, and tell Play installs that a newer version
exists. It is data only, never code, signed with a key kept off the website, rejected when
unsigned, altered, older than the file the phone already has or expired; it cannot reach
keys, messages, expiry times or identity checks, and bug fixes or new screens still need a
new version (for Play users, a new bundle through Google Play). See
[how to publish settings](docs/DEPLOYMENT-GUIDE.md#push-settings-over-the-air-no-app-build-no-play-upload),
the [threat model](docs/THREAT-MODEL.md#signed-settings-changes-without-an-update-062) and
[verification](docs/VERIFICATION.md#release-062--signed-settings-and-google-play-sign-in).
"Google sign-in cancelled" on a Play install is a setup issue, not a bundle defect: Play
re-signs the app with its own certificate, which must be registered with Google
([steps](docs/GOOGLE-SETUP.md#phone-installs-from-google-play-play-app-signing)); the release
scripts now accept that certificate and pass both Android OAuth clients to the relay, and the
script that installs the relay's settings on the VM now accepts a list of them (it accepted
exactly one before, which would have made that publish fail). The owner has since registered the
Play certificate and the relay was published with both Android clients (see the
[verification notes](docs/VERIFICATION.md#release-062--signed-settings-and-google-play-sign-in)); a real
sign-in from a Play install has not been observed by this work. One change made by the owner
after 0.6.1 ships with it: the in-app policy summary no longer carries the paragraph about the
admin (that the admin sees a user's status and can save a photo sent to it); the privacy and
security pages still say so. Website installs of 0.5.6 to 0.6.1 get 0.6.2 from the in-app update
prompt (tested on an emulator only); Play installs update only through Google Play.

Release **0.6.1/code 42** keeps long chats fast and fixes the keyboard. A chat opens with its
newest messages first (on the test emulator a 100-message chat showed nothing for 3 to 4 seconds
before; the first screen now appears in about half a second and older messages are prepared as
you scroll up), a message that arrives is shown as soon as it is stored instead of after the rest
of the sync pass, and the work a busy chat repeated on every refresh (re-reading every stored
message, walking every row four times a second) is gone. Opening the keyboard now pushes the
newest messages up with the composer instead of leaving them behind it. The phone keeps up to 300
live messages (it was 100, which a busy one-hour chat reaches, and then sending stopped with a
generic error). A full phone no longer stops or shows an error: it quietly removes the messages
that would expire soonest, only ones already read or sent and never an unread one, so in a very
busy phone the oldest read messages can vanish a little before their timer. Who can read what, the
per-message keys and every expiry are unchanged. It is a client-only change (no relay update); installs of
0.5.6 to 0.6.0 get it from the in-app update prompt. Measured on an emulator with a software
Keystore only; physical phones, where each Keystore operation is slower, were not tested. See the
[threat model](docs/THREAT-MODEL.md#long-chats-the-message-limit-and-the-keyboard-061) and
[verification](docs/VERIFICATION.md#release-061--long-chats-and-the-keyboard).

Release **0.6.0/code 41** opens photos full screen: edge to edge on black, no border or
padding, and one close cross at the top right instead of a white sheet with a Done button.
On the **official admin's phone only**, pressing and holding a photo offers to save it to
the gallery, including a photo that was sent as view-once; the saved copy is an ordinary,
unencrypted file in Pictures/Vanishr that does not expire (Android 10 or later). Every other
account's app is unchanged: it has no save option and still wipes a photo's decrypted bytes
as soon as it is drawn. Anyone who messages the admin should assume the admin can keep a photo
they send; the privacy and security pages say so (the in-app summary did too in 0.6.0 and 0.6.1,
and no longer does: see the 0.6.2 notes). It is a client-only
change (no relay update); installs of 0.5.6 to 0.5.9 get it from the in-app update prompt, which
opens the browser and still needs the user's install approval (the prompt and an in-place update
were checked on an emulator against the published feed; the automatic check runs at most once a
day). Physical phones were not tested. See the
[threat model](docs/THREAT-MODEL.md#photo-viewer-and-the-admins-save-option-060) and
[verification](docs/VERIFICATION.md#release-060--full-screen-photos-and-the-admins-save-option).

Release **0.5.9/code 40** fixes the delay after opening the app, when tapping a chat right
after start-up could wait several seconds before anything responded. Opening a chat, the
chat list and unread badges no longer wait behind a sync or an encrypted write; chats the
phone already knows open at once, and a running sync steps aside for a send or other action.
On an emulator with synthetic data the admin's 64-contact list went from about 26 s to under
1 s and a tap with the sync worker blocked from about 4.7 s to about 0.1 s. Who can read
what is unchanged. It is a client-only change (no relay update); installs of 0.5.6, 0.5.7 and
0.5.8 get it from the in-app update prompt, which opens the browser and still needs the user's
install approval (the prompt and an in-place update were checked on an emulator against the
published feed; the automatic check runs at most once a day). Physical phones, and phones with
hardware-backed key storage, were not measured. See the
[threat model](docs/THREAT-MODEL.md#responsiveness-and-the-open-vault) and
[verification](docs/VERIFICATION.md#release-059--startup-and-tap-responsiveness).

Release **0.5.8/code 39** fixes the automatic chat between the official admin and each
new account, which never showed Online, Typing or Last seen. It now shares them like any
other direct chat while the saved identity still passes the app's admin pin. That chat
remains separate from independent verification, so groups, private profile photos and
the contacts backup still need it. **The admin and the new account must both update**;
an older app on either side shares nothing. It is a client-only change (no relay
update) that also makes the admin's status visible to introduced accounts. See the
[threat model](docs/THREAT-MODEL.md#automatic-official-admin-conversations) and
[verification](docs/VERIFICATION.md#release-058--admin-chat-presence).

Release **0.5.7/code 38** adds an optional, off-by-default encrypted contacts backup.
Verified contacts and private nicknames are sealed on the phone with a recovery key
only the user holds and uploaded by a short `dataSync` foreground service; a new
phone restores a contact only if the relay still reports exactly the identity the
user verified before. It never includes private keys, sessions, messages or photos.
It requires relay schema 13, which was deployed before the APK was offered. It is a
direct-download change only: the Play 0.5.1 declarations were not updated and need review
before any Play build includes it. See [encryption](docs/ENCRYPTION.md#8-account-backup-opt-in) and
[verification](docs/VERIFICATION.md#release-057--encrypted-contacts-backup) for what was
and was not tested.

Release **0.5.6/code 37** fixes fresh Google/password deletion confirmation
being rejected for a small phone/server clock difference. It adds clear,
account-bound retry and confirmed-deletion feedback without bypassing ownership
checks or deleting local data before server confirmation. This client-only
update preserves 0.5.5 offline first-message support. See
[release verification](docs/VERIFICATION.md#release-056--google-and-password-account-deletion-confirmation)
for tested behavior and provider/device limitations.

Release **0.5.5/code 36** adds standard libsignal offline first-message fallback
keys, fixing new-user sends blocked by an exhausted/expired recipient key pool.
It requires relay schema 12 and an updated recipient app. **The official admin
must update in place and open Vanishr once to publish its own fallback keys.**
New senders must also update; ordinary contacts still need independent identity
verification. Fallback keys have bounded lifetimes and do not extend disappearing
messages. See [current verification and rollout status](docs/VERIFICATION.md#release-055--offline-first-message-support).
The reported Motorola Edge 50 Pro / Android 16 black screen is not confirmed fixed.

Release **0.4.8/code 28** keeps the 0.4.7 Play-safety controls and makes official
administrator onboarding bilateral: every enrolled account appears in the
administrator's chat list during background sync before either side sends a
message.

Release **0.4.7/code 27** adds fresh-authentication account deletion with
interrupted-request recovery, server-side blocking, metadata-only safety reports,
Terms acknowledgement and public app/privacy/deletion resources. The signed Play
AAB disables sideload update prompts; the direct-download APK retains its usual
update path. **It is not Play-approved:** the explicitly retained automatic
The relay, public APK and policy pages are published; 54 targeted Android tests,
42 server tests, six update unit tests and live synthetic safety checks passed.
See [0.4.7 verification](docs/VERIFICATION.md#release-046--play-candidate).

Release 0.4.5/code 26 adds the Vanishr logo (launcher and themed icon,
notification icon, app headers, website favicon and social preview) and an
official-admin chat. Accounts created after the relay update automatically get
the permanent official admin, **Vanishr (@vanishr)** (renamed **IRL (@irl)** on 2026-12-27), in their chat list; the
admin sees those new accounts in a paged list (64 per page). The signed app pins
the official relay origin and the admin's account/device/public-identity
fingerprint, so this one conversation needs no manual safety-number step, and an
unexpected key change blocks it. This automatic trust is separate from independent
verification: groups, private profile photos, presence still
require it (0.5.8 later made presence an exception for this one chat). Existing accounts are not backfilled, and no email address is stored.
The relay also allows exactly one admin, permanently pinned to the existing account.
Evidence: 22 targeted relay integration tests, 20 targeted native Android tests
on an isolated Android 12 emulator, unit tests and QA/release lint. The full
JVM/Android suites, physical devices and the signed live workflow were not rerun.
See [verification](docs/VERIFICATION.md#release-045).

Release 0.4.2/code 23 adds Android-permitted photos in pages, transfers only requested originals,
and continues while the owner's chat is closed using a persistent End access
notification. Phone lock, revocation and the 15-minute session deadline end access.
Clear chat follows Remove contact in the direct-chat menu and removes only local
messages/unsent items, preserving the contact and verified identity. The candidate
passed 63 JVM tests, all 99 Android QA methods, unit tests, QA/release lint and the
signed live workflow with actual FCM, background photos and post-clear messaging.
The relay, signed APK, matching source and no-store code-23 feed are published
and verified on 2026-09-24. Install over the existing app without uninstalling
or clearing storage.
See [verification](docs/VERIFICATION.md#release-042).

Release 0.4.1/code 22 adds Last seen in the direct-chat header when a
mutually saved, verified contact is offline. Typing and Online take precedence;
only the latest activity within 24 hours is retained. Both contacts must update.
The full JVM gate, 91 Android QA methods, unit tests, lint, narrow-screen checks
and signed live workflow pass, including reciprocal last seen and actual FCM.
The relay, signed APK, matching source and no-store code-22 update feed are
published and verified on 2026-09-23. Install over the existing app without
uninstalling or clearing storage, and open both updated phones online.
See [verification](docs/VERIFICATION.md#release-041).

Release 0.3.9/code 21 addresses recurring PIN/pattern prompts after biometric
phone unlock on older Android. It retains encrypted Keystore storage and
app-enforced secure/unlocked-phone checks; new Android 15+ keys also retain
Keystore lock enforcement. Existing protected records may need one final
credential unlock to migrate, and Android can still require a credential after
reboot. All 89 Android QA tests, device-security checks, QA/release lint and the
signed live workflow pass on Android 12. The signed APK, matching source and
no-store code-21 update feed are published and verified on the existing site.
Physical/OEM biometric behavior remains unverified. Install over the existing
app without uninstalling or clearing storage. See
[verification](docs/VERIFICATION.md#release-039).

Release 0.3.8 fixes a timing issue that could discard a contact's photo
reply when both people request photos at once. It also prevents the status timer
from reading a closed account vault. All 83 Android QA tests, lint and the signed
live workflow passed, including delayed contact-photo display and removal.
The signed APK, matching source and code-20 update feed are published and verified
on 2026-09-22. Update over the existing app without clearing storage, and open
both updated phones online to refresh photos. See
[verification](docs/VERIFICATION.md#release-038).

Release 0.3.7 adds name-only chat rows/headers and short-lived peer
Online/Typing status, retaining the read-only username in Contact profile.
JVM verification, 80 Android QA tests, narrow-screen checks and signed live
presence/FCM/messaging tests passed. The signed workflow also exposed a stale
sync callback during sign-out; its guard passed four focused regressions and
the complete signed rerun. The relay, signed APK, matching source and code-19
update feed are published and verified on 2026-09-22. Install over the existing
app without uninstalling or clearing storage. Both contacts need 0.3.7 for live
status. See [verification](docs/VERIFICATION.md#release-037) for evidence.

The APK has this tested cloud relay prefilled:
`https://vanishr-dev-ec0d36067d.hhb5hebdbfagapbu.centralindia.sysgen.cloudapp.azure.com`.
It works independently of the developer's computer. Android 9 or later and a
device screen lock are required. Public TLS uses a normally trusted certificate;
no manual CA installation is needed for this hosted build.

The hosted candidate includes the profile, username contact lookup and
account-switching flows below, with Google/FCM client configuration. Provider
configuration is deployed on the dev/test relay. Google sign-in is restricted to
approved test accounts. Actual FCM delivery and tapping into the correct chat
passed on the dedicated release emulator for 0.3.5. Physical-phone/Doze behavior
and broader Google-provider acceptance still require device testing.

Version 0.2.6 removes the separate app lock while retaining phone-lock protection.
Install this signed update over an older release once, without uninstalling or
clearing app data, to receive future daily update prompts. My profile also has
Check for updates. Updates open a browser download and require Android's install
approval; executable code is not silently replaced.

Version 0.2.7 adds immediate send feedback and compact inline profile saves.
Sending clears the composer immediately and leaves later drafts untouched;
network delivery still takes time. My profile keeps both editors open with
inline saving/error states. The public APK, matching source and update feed
were verified anonymously on 2026-09-18.

Version 0.2.8 fixes session-expiry recovery without
requiring Use another account or local sign-out. It refreshes Google credential
state and safely reenrolls the same device keys after fresh authentication.
The public APK, matching source and update feed were verified anonymously on
2026-09-19. Controlled Google recovery tests and live password-session recovery
passed; an actual Google-provider retry on the user's phone remains unverified.

Version 0.3.0 adds invite-only groups with up to 200 members
including the owner. It supports encrypted text/photos, disappearing content,
accept/decline, member lists, owner removal, leave/close and per-member receipts.
Members independently verify the owner and explicitly trust that owner to verify
invitees. New membership needs owner approval before sending resumes; setup for
large groups can take several foreground sync cycles. The group-capable relay
is deployed in the existing resource group. The public APK, matching source and
version-code-12 update feed were verified anonymously on 2026-09-19. All group
participants need 0.3.0 or later; install over the existing signed app without
uninstalling or clearing data.

Version 0.3.1 brings the Compact Classic UI: one compact home toolbar,
search and unread filtering, smaller conversation rows and a matching chat
composer. Contact profile, My profile, attachments and group actions open as
secure bottom sheets. Existing actions and trust checks are retained; an unsent
chat draft survives same-conversation profile edits in memory and still clears
on backgrounding. The signed live workflow, five 320dp/130%-text checks, and
public APK/source/update-feed verification passed on 2026-09-20. Install over
the existing app without uninstalling or clearing data.

Version 0.3.2 includes the empty-state alignment fix. No conversations
yet, All caught up and No matching conversations now center each line of text.
The audit also covers empty direct/group chats and startup/storage messages,
including 320dp screens with 130% text. Signed release/lint, device-security and
live messaging checks passed. The public APK, matching source and version-code-14
update feed were verified anonymously on 2026-09-20. Install over the existing
app without uninstalling or clearing data.

Version 0.3.3 adds private profile photos. My profile lets you choose,
preview, save or remove a photo. Photos are shared through Signal only between
mutually added, independently verified contacts, never in username lookup.
Received copies expire within 24 hours unless refreshed. This release also
corrects the fresh-install Keystore error wording and Google sign-in screen flash.
The Android 12-14 PIN-unlock workaround remains necessary on affected phones.
Signed and live release checks passed. The public APK, matching source and
version-code-15 update feed were verified anonymously on 2026-09-20.

Version 0.3.4 adds automatic remembered sign-in for both Google
and password accounts, and a fix for crossed profile-photo requests between
mutually verified contacts. One sign-in after upgrading may be needed to obtain
the new encrypted renewal credential. Normal use renews it automatically; explicit
sign-out, device replacement, a relay Redis reset or 30 days without renewal still
requires authentication. Already-stalled mutual photo exchanges retry promptly
without making photos visible in search. Signed live verification and relay
deployment passed. The public APK, matching source and version-code-16 feed
were verified anonymously on 2026-09-21. Install over the existing signed app
without uninstalling or clearing data. Both contacts should update and open the
app online to complete photo exchange. See [verification](docs/VERIFICATION.md).

Version 0.3.5 adds notification-to-chat navigation. A generic
notification can carry a short-lived random reference; after phone unlock and
authenticated sync, tapping it opens the matching verified direct or group chat.
Expired, superseded, read or invalid references safely return to the chat list.
View-once content still requires Open. Push registration no longer gets dropped
behind unrelated busy UI work, and My profile shows its registration status.
The signed live FCM delivery/tap workflow passed. The public APK, matching source
and code-17 feed were verified anonymously on 2026-09-21. Install over the
existing signed app without uninstalling or clearing data, then open the app
and enable notifications in My profile with Android permission allowed.

Version 0.3.6 makes notifications on by default when no preference
has been saved. After sign-in, Android 13+ asks for notification permission once;
choosing Allow enables automatic registration without changing the profile toggle.
A saved Off preference is preserved, including a legacy Off value written during
sign-out by an older release; enable it once in My profile if needed. Sign-out now
suspends alerts without changing that preference, and late registration callbacks
cannot reactivate them. The signed default-on permission/FCM/tap workflow passed.
The public APK, matching source and code-18 feed were verified anonymously on
2026-09-21. Install over the existing app without uninstalling or clearing data.

This is development/test hosting under the Visual Studio Azure benefit, not
a production-service launch or an independently reviewed security release.

## Public Website

The public information site is **https://vanishr-download.vercel.app**, with
Android download, security and website-privacy pages. It uses crawlable static
HTML, canonical URLs, social previews, structured data, robots.txt and
https://vanishr-download.vercel.app/sitemap.xml. The optional llms.txt summary
points to factual pages; it is not a special Google or AI ranking mechanism.

Search Console ownership is verified. Google accepted the sitemap and discovered
all four pages. A separate homepage indexing request hit Google's daily quota on
2026-09-21; retry after Google resets that quota. The homepage was still
"Discovered - currently not indexed" at verification. Submission does not guarantee
indexing, rankings, traffic or inclusion in AI answers.

Website-only Google Analytics uses the **Vanishr Website** property (`555211785`),
web stream `15815337269`, measurement ID `G-T42R6HPR2E`. The
[Analytics dashboard](https://analytics.google.com/analytics/web/#/a364733818p555211785/reports/intelligenthome)
requires the owner's Google sign-in. No Google tag loads before consent. Visitors
can decline or revoke analytics, and GPC/Do Not Track keeps it off. Google signals,
user-provided data and enhanced measurement are off; ads personalisation is
disallowed in all 307 regions. The Android app remains analytics-free. Initial
reports can include the deployment's consented QA visit/download event.

For a website-only rebuild, [scripts/prepare-website.ps1](scripts/prepare-website.ps1)
requires the locally audited, published app release and writes a separate
`.tools/vercel-website-<version>` stage without changing its APK, source or feed.
See the [manual deployment guide](docs/DEPLOYMENT-GUIDE.md) for the Terms-page
and native-popup source locations, new app versions, Vercel production uploads,
website-only releases and public update-feed verification.
The shared [renderer](scripts/render-website.ps1) also runs from future app release
packaging. Public Google IDs belong in [download/site-settings.json](download/site-settings.json),
never credentials. Upload only the audited generated stage, not the templates or
repository root. Hosting remains static-only on the existing Vercel Hobby project;
no Azure resources or paid add-ons were changed for this website.

## Included

- Signup/login, one active device per account, explicit device replacement.
- Invite-only groups, up to 200 members including owner and outstanding invitations.
- Profile avatar, owner-editable shared display name and unique username.
- Optional encrypted profile photos shared only with mutual verified contacts.
- Contact profile with an editable local display name and read-only username.
- Non-destructive sign-out and isolated account switching without Android's Clear data step.
- Username contact lookup followed by independent safety-number verification.
- Official Signal libsignal sessions with mandatory independent peer verification.
- Text and encrypted image messages; per-image keys remain inside Signal envelopes. A photo is drawn in the chat as a small
  picture that opens full screen when touched; photos sent together (up to 6, which is what the relay takes in a minute) arrive as one
  album, a square of up to four with "+N" on the fourth, which the viewer pages through. A view-once photo is not drawn: it stays
  a row that opens once. The pictures live in memory only and go when the app leaves the screen.
- An emoji panel in place of the keyboard, one to three emoji sent alone drawn large without a bubble, and faces typed with keys
  (":)", ":D", "<3") turned into emoji when the word is finished or the message is sent (one press of delete brings the face back).
- View once, 12 hours or 24 hours (a 12-hour message travels as the 24-hour kind with an earlier deadline); delivery/read
  status and hard Redis TTLs.
- Reply-with-quote (the quote names whose words they are), a fixed six-emoji reaction drawn as a pill on the message, and
  delete-for-everyone (no placeholder left behind) for a 1:1 message, edit for a sent 1:1 text message, and, for any message,
  Forward, Copy and Info; none of the reply, reaction and edit actions apply to group messages. Press and hold a message for the
  menu; swipe a message to the right (yours or theirs) to reply; pull a chat in the list to the right for Mute and Clear chat or to
  the left for Remove contact and Block user (the row stays open until one is touched, and each that erases asks first); tap a
  contact's name or picture in a chat to open their profile.
- On the admin's phone, a contact that reinstalls Vanishr or changes phone is kept for review ("Identity changed. Tap to
  review") instead of failing the whole contact list; the new identity is used only after its safety number is shown and
  accepted.
- Foreground HTTPS polling / WSS, bounded offline ciphertext queues, optional generic FCM.
- Phone-unlocked Android Keystore vault without a separate app lock, per-message content keys, screenshot flags,
  no-backup storage and background expiry cleanup.
- Automatic update prompts and a manual update check; Android-approved signed APK installation.
- Real Redis/PostgreSQL integration tests and Android security instrumentation.

No calls, voice messages, multiple active devices per account, stories, public channels, history
search, browser client or permanent message/media history. Images are bounded to 2 MiB and stored
transiently in Redis, not persistent object storage. Java 21 is required by the pinned libsignal
release.

## Local Setup

Requirements: JDK 21 in `JAVA_HOME`, Maven 3.9+, PowerShell 7.4+, Docker Desktop
with Linux containers, and Android SDK platform 36 / build tools 36. Set
`ANDROID_HOME` if the SDK is not at the standard Windows location. The build
script downloads Gradle 8.13 only after checking its pinned SHA-256.

From the workspace root:

```powershell
mvn -B -ntp '-Dmaven.repo.local=.tools/m2' verify
.\scripts\build-android.ps1 -Tasks :app:assembleDebug,:app:lintDebug
.\scripts\start-local.ps1
```

The start script generates random credentials and a local CA in ignored
`.secrets`, creates seven-day TLS certificates, builds the relay, and waits for
healthy services. The CA private key is discarded after issuance. It binds only
loopback, choosing the next free port if 8443 is occupied. It does not install a
trusted CA, change system certificate settings or disable TLS verification.

Default relay: `https://localhost:8443/health`.
Android emulator origin: `https://10.0.2.2:8443` (use the printed port).
This is an API, not a web chat page. Browser access to the generated local CA
will warn until that public certificate is explicitly trusted.

Install [the debug APK](android/app/build/outputs/apk/debug/app-debug.apk) on a
test emulator/device with a screen lock. For local development only, install
the public `.secrets/ca.crt` as a **user CA on the test device** using Android
Settings > Security > Encryption & credentials > Install a certificate > CA
certificate. Debug builds accept explicitly installed user CAs; release builds
trust system CAs only. Never add a trust-all client or use certificate bypasses.
Local TLS certificates include localhost, 127.0.0.1 and the emulator's 10.0.2.2.
Real devices require a reachable HTTPS hostname and a matching trusted certificate.

Unlock the phone normally, open Vanishr, create an account, and repeat
on a second device/account. Tap your avatar on the Chats screen to open My profile
and edit your shared display name or unique username. Only your authenticated
account can change either field.
Usernames use 3-32 lowercase letters, numbers, underscores or hyphens; duplicate names are
rejected even under simultaneous claims. The old username becomes available again,
but existing contacts and encrypted messages remain attached to your stable account
ID and keys, not to the reusable username. Use the new username for password login.

From 0.5.3, new Google accounts receive a random `word-word-1234` username
using two 512-word English lists and a four-digit number (1000-9999).
The database enforces uniqueness and collisions are retried. Existing usernames,
including older `g_...` names, stay unchanged; My profile still supports renaming.
The readable name is not a password, identity proof or admin designation.
Both participants, including the official admin, should update to 0.5.3:
older clients can reject hyphenated profiles, contact searches or group members.

The profile display name is separate, need not be unique, and is visible through
authenticated account lookup. Older local profile names are not uploaded until
you explicitly choose Save name. In a conversation, the three-dot menu's Profile
opens the other person's Contact profile, not your own account. Their username is
read-only. Its Display name field edits only the name you see for that contact;
the change is encrypted locally and cannot change their shared profile, username,
or what they call you. Use profile name restores their shared name. The separate
contact-name menu action has been removed, with existing saved names preserved.
Profile and username changes refresh while online; they are not identity proofs
and do not replace independent verification.
Add a contact by username, then compare their safety number with their
Profile > Verify identity over an independent trusted channel. Lookup alone
does not establish trust. The app rechecks the identity before pinning it.
The input expiry selector (inside the message field: View once, 12 hours or 24 hours) controls the next message. Opening view-once content
consumes its local content key before display. Long-press removes local/relay
content; it cannot erase content already retained by the other device.

Backgrounding clears visible content and memory; returning on an unlocked phone
opens the retained account automatically. Profile > Sign out, or Use another account
on a returning login screen, revokes the current session and stores its chats,
contacts, profile and Signal state in a separate encrypted account partition.
Signing in again restores that account only after server authentication, using
the same device and identity keys. Other accounts cannot read its messages or
send its pending outbox. Already-queued relay messages remain deliverable until
their original deadlines; unsent local messages retry when their account returns.
Read acknowledgements are attempted before session revocation and retained for
retry if offline. Google sign-in state and notifications are reset on sign-out.
The registered device is not deleted, and no message lifetime is extended.
Offline logout cannot prove immediate server token revocation; normal token TTLs
still apply. This is not remote account deletion or recovery of expired content.

Version 0.2.2 erased local keys on sign-out. Version 0.2.3 corrects that behavior,
but cannot recover already-erased keys or decrypt ciphertext addressed to them.
Those older accounts may require one explicit device replacement and renewed
contact verification. Do not clear app data or uninstall to perform this update.

Stop local services without deleting account metadata:

```powershell
docker compose --env-file .secrets/local.env -f infra/compose.yml down
```

Redis content and sessions disappear on restart. The named PostgreSQL volume
holds only account/device/public-key metadata. Keep `.secrets/local.env` while
reusing that volume: regenerating a database password does not change an existing
PostgreSQL account password. Local certificate renewal currently requires
operator-managed reissuance preserving the database credentials; the seven-day
fixture is not an automatic production certificate-management system.

## Verification

VS Code task: `Vanishr: Verify Security Foundations`. It runs the same JVM,
packaged-relay dependency-boundary, Android build and lint checks below.

```powershell
mvn -B -ntp '-Dmaven.repo.local=.tools/m2' verify
.\scripts\build-android.ps1 -Tasks :crypto:test,:app:assembleDebug,:app:lintDebug,:app:assembleDebugAndroidTest
.\scripts\test-android.ps1 -Serial emulator-5580
```

For the credential-dependent Keystore test, use a newly created emulator named
`Vanishr_Security_Test`, then run:

```powershell
.\scripts\test-android.ps1 -Serial emulator-5580 -ProvisionTestCredential
```

That option verifies the dedicated emulator's name, **erases only its Vanishr
test-app data**, provisions a temporary random device credential, runs the
Keystore test, then removes the credential and test data. Never use that emulator
for real content. Without this option, the positive Keystore test skips if the
device is not unlocked; the unsecured-device rejection test skips
on a device with a screen lock. A skipped test is not a demonstrated guarantee.

To start the dedicated emulator created in this workspace setup:

```powershell
& "$env:ANDROID_HOME\emulator\emulator.exe" -avd Vanishr_Security_Test -port 5580 -no-snapshot
```

Release compilation is available via `scripts/verify.ps1 -Android -Release`.
That verification command does not require signing credentials. To create an
installable release APK with a private local signing key:

```powershell
.\scripts\package-apk.ps1 -InitializeSigningKey
```

Subsequent builds use `.\scripts\package-apk.ps1` and reuse the same key. The
script restricts the signing directory to the current Windows user, keeps
passwords out of command arguments, and verifies the APK signature and size.
The [signed APK](android/app/build/outputs/apk/release/app-release.apk) is a
development build, not a security-reviewed product. Packaging does not create a
backend; the `-RelayOrigin` option verifies and prefills an existing HTTPS relay.
It cannot update an installed debug-signed build because their signers differ.
Uninstalling the debug app erases its local data; do not do so on a real account
without understanding the device-replacement consequences.

Keep `.secrets/android-signing` private and back it up securely offline. Losing
that key prevents compatible app updates. Never upload that directory to Vercel,
GitHub, a download site, or a cloud build. Review the release and AGPL licensing
requirements before public distribution. Debug signing is for local testing only.

### Updating An Installed App

UI, profile, authentication and native-code changes require a signed APK update.
Install the new APK over the existing release; do not uninstall or clear data.
Matching package ID and signing certificate preserve local state during an update.
Sign out in 0.2.3 also preserves encrypted accounts. Uninstalling the app or using
Android's Clear data still removes local keys and can make old messages unreadable.

Starting with 0.2.6, Vanishr checks the fixed HTTPS download feed at most once a
day while foregrounded. My profile > Check for updates also checks manually.
A newer compatible release offers Download or Later. Download opens the browser;
Android still asks before installation and verifies the package signer. An app
older than 0.2.6 needs this first APK installation before it can show prompts.
The feed must be published alongside its APK; a missing/offline feed does not
block chats. No account data or authentication tokens are sent to the update host.

Version 0.2.6 removes the separate Unlock Vanishr screen and the five-minute key
authentication window. It relies on the phone being unlocked, while keeping
encrypted storage and background memory clearing. Existing encrypted records
migrate without resetting message deadlines, consuming view-once content, or
replacing identities. Older keys may need one normal phone PIN/pattern/password
unlock before migration. If a key is missing or invalidated, the app preserves
the ciphertext and reports the error; reinstalling cannot recover that key.

Relay-side changes can be deployed without an APK when the client API stays
compatible. Native UI and encryption changes still require signed packages;
reopening the app twice cannot install them silently. This app never downloads
scripts or DEX to replace running UI or encryption logic.

## Cloud Hosting And Cost

The user approved an **INR 1,200/month planning budget from existing Azure
credits** for an isolated development/test deployment. Only the new
`vanishr-dev-rg` was changed. No existing resource group, subscription spending
limit, shared database, App Service plan or existing app was modified.

Current Central India baseline, using 730 hours/month and public retail prices
checked on 2026-09-16:

| Item | Monthly estimate (INR) |
| --- | ---: |
| One Standard_B2pls_v2 ARM VM, 4 GiB RAM (owner approved 31 December 2026; price checked then) | 1,519 |
| One 32 GiB Standard HDD OS disk | 161.43 |
| One Standard public IPv4 address | 348.72 |
| Fixed baseline | **~2,029** |

Disk operations and outbound traffic are additional metered usage. Temporary
private artifact storage was created only for deployment and deleted afterward;
that small one-time usage may appear in billing. There is no managed Redis,
managed PostgreSQL, ACR, paid monitoring, paid domain or autoscaling service.
Redis, PostgreSQL and the relay run inside the same VM with memory caps. The
HTTPS proxy uses an automatically renewed public certificate and verified TLS
to the relay; the database ports are not public. Host swap is disabled.

The portal reported INR 12,084.08 of credit remaining at preflight. That is a
point-in-time report, not a reserved allocation. The subscription still has
**Spending Limit: On**. Existing workloads share the same credit and quotas:
creating a separate resource group does **not** guarantee protection from
subscription-wide credit exhaustion. The user approved this residual risk.
The `vanishr-monthly` resource-group budget sends 50%, 80% and 100% alerts to
the account owner. **Azure budgets do not stop spending** and billing data can
lag. Keep the subscription limit on; never enable paid Marketplace products,
support plans or upgrades to bypass it. Visual Studio credits are for dev/test.

The Vercel `vanishr-download` project is static-only on the Vanishr **Hobby**
team. The plan was verified active with no payment method added; no upgrades,
analytics, functions, Blob store or other integrations were enabled. Its
91.8 MB upload contains only the APK, source archives, notices and static page.
Hobby quotas can pause access. It is not unlimited or a backend-hosting service.

### Operations

The infrastructure template and deployment script are restricted to
`vanishr-dev-rg`; the script refuses an existing group without its local
ownership record and rejects what-if changes outside the group or deletions.
Local SSH keys, deployment state and release signing material are in ignored
`.secrets`. Runtime secrets are generated only on the VM under
`/opt/vanishr/.secrets`. Publication uses protected Azure managed-command
parameters and short-lived private artifact URLs because direct SSH was blocked
from the development network. Never upload that private directory to Vercel.

```powershell
.\scripts\deploy-azure.ps1 -Action Status
.\scripts\publish-azure.ps1 -Action Check
```

After rebuilding and testing a relay change, publish only the allowlisted
artifact with `.\scripts\publish-azure.ps1 -Action Publish`.
Do not redeploy the VM merely to publish application code. Internal certificates
expire one year after provisioning and require planned renewal; their CA
private key is discarded. The public certificate renews through Caddy.

To pause **only this VM's compute**:

```powershell
az vm deallocate --subscription 44027c71-593a-4d51-977b-ab0604cb76eb --resource-group vanishr-dev-rg --name vanishr-dev
```

The disk and public IP remain billable while the VM is deallocated (about INR
510/month together). `az vm start` with the same subscription/group/name
resumes it; queued messages and authentication sessions were memory-only and
are lost. To stop every Vanishr Azure charge, the owner must explicitly delete
only `vanishr-dev-rg`, which also destroys its account metadata and deployment.
Do not remove or modify other groups in a cleanup script.

Build the signed hosted APK with the existing signing identity:

```powershell
.\scripts\package-apk.ps1 -RelayOrigin 'https://vanishr-dev-ec0d36067d.hhb5hebdbfagapbu.centralindia.sysgen.cloudapp.azure.com'
```

The source release was authorized under AGPLv3. Read [NOTICE.md](NOTICE.md)
and the full [LICENSE](LICENSE). Dependency notices are bundled in the app;
the download site also provides the source and upstream libsignal archive.
Source availability is not an independent legal or dependency-security review.

See [test evidence and release gates](docs/VERIFICATION.md). The Maven tests use
real disposable Redis/PostgreSQL containers but MockMvc for controller calls;
`LiveRelayTest` separately tested real public TLS/hostname/CA handling and
encrypted text/maximum-size blob delivery and read deletion on the Azure VM.

## Push Configuration

Google sign-in and push owner setup, release certificate fingerprints and live
acceptance checks are documented in [docs/GOOGLE-SETUP.md](docs/GOOGLE-SETUP.md).
The implementation is present but neither provider is enabled by an empty or
placeholder configuration. A signed release build does not turn a dev/test
subscription into a production entitlement.

FCM is off by default. Enable it only with your own Firebase project and scoped
application-default/service-account credentials outside source control. Set
`FCM_ENABLED=true`, `FCM_PROJECT_ID`, and `GOOGLE_APPLICATION_CREDENTIALS` for a
direct relay process. For Compose, add a local uncommitted override mounting the
credential file read-only and setting that variable; the base stack deliberately
does not mount cloud credentials. Do not paste service-account JSON into chat.

Before building Android, set `FIREBASE_APP_ID`, `FIREBASE_API_KEY`,
`FIREBASE_PROJECT_ID`, and `FIREBASE_SENDER_ID` from the Firebase Android app.
These are client configuration identifiers, not server credentials; restrict
the Firebase API key appropriately. Analytics is not included. Notification
opt-in is explicit; only a generic `new_message` event crosses FCM. Display text
is always "New message", with no sender, image, key, token or message content.
Push delivery has not been validated against a live Firebase project here.

## Security Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Threat model](docs/THREAT-MODEL.md)
- [API and minimal schema](docs/API.md)
- [Encryption and key management](docs/ENCRYPTION.md)
- [Verification and limitations](docs/VERIFICATION.md)

libsignal is AGPLv3 and third-party use is unsupported: obtain a licensing and
security review before distributing. A malicious server can retain ciphertext,
deny service, collect metadata and forge receipt status. A malicious recipient
can copy content or photograph a display. Endpoint compromise is out of scope.
TTL and cryptographic erasure are not claims of forensic physical destruction.