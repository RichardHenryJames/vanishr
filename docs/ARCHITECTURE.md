# Architecture

> **Retired:** the private chat server described here was removed on 1 January 2027. The current system is in
> [../ARCHITECTURE.md](../ARCHITECTURE.md).

Vanishr is an Android-first one-device-per-account messenger with direct chats
and invite-only groups of up to 200 members. The
implementation is a security-focused development foundation, not a reviewed
production messaging service. Read [THREAT-MODEL.md](THREAT-MODEL.md) first.

```mermaid
flowchart LR
    A[Signed Android client A] -->|HTTPS: Signal ciphertext| R[Java 21 Spring relay]
    R -->|Atomic TTL: ciphertext only| E[Nonpersistent TLS Redis]
   R -->|Accounts, public keys, group membership| P[TLS PostgreSQL]
    R -->|Generic wake-up only| F[FCM]
    R -->|HTTPS / WSS| B[Signed Android client B]
   B -->|Phone-unlocked access and decryption| K[Android Keystore + encrypted vault]
```

## Ownership

- `client-core`: official libsignal 0.102.3 session adapter, independently pinned
  identities, authenticated content envelope, AES-256-GCM image encryption and the
  AES-256-GCM/HKDF sealing of the opt-in account backup.
- `android`: native UI, Android Keystore storage, crash-consistent ciphertext
  outbox and acknowledgements, image import, expiry, notifications, HTTPS/WSS, and
  the opt-in contacts backup with its `dataSync` upload service.
- `relay`: Spring Boot 3.5.16, BCrypt account login, opaque hashed-token sessions,
  PostgreSQL public prekey distribution, atomic Redis delivery and deletion, and
  bounded storage of one opaque encrypted backup blob per opted-in account.
- `infra`: digest-pinned local containers, verified TLS for every service,
  memory-bounded Redis without disk persistence, replication or swap.

The Maven relay has a **test-only** client-core dependency for integration tests.
The packaged relay has no libsignal or client-core dependency and no decrypt API.
The Android app is distributed separately, not served as executable web code by
the relay. A server compromise therefore does not replace running client code.

Foreground startup automatically opens the vault when the phone is unlocked.
Backgrounding clears the UI and closes the in-memory engine; returning reopens
the encrypted state without a separate app PIN or device-credential prompt.
Legacy authentication-bound vault/content keys migrate atomically to new
phone-unlocked keys without consuming view-once content or extending expiry.

Google and password accounts retain an encrypted, rotating renewal credential so
ordinary reopening does not require provider/password input after the one-hour
access token expires. The request layer renews before expiry or retries once after
a 401. The relay atomically rotates hash-only access/renewal records; renewal is
bounded to 30 days and tied to the current device generation. The client commits
a random replacement handle before rotation to recover a lost response. Network
failure retains encrypted account state; rejected renewal clears credentials only.
Explicit sign-out removes both credentials and parks content as before. Redis
reset, device replacement or 30 days without renewal requires sign-in again.

A separate bounded HTTPS client checks the static download site's `updates.json`
at most daily automatically, or on demand from My profile. It sends no account
credentials or identifiers and never shares the relay client's bearer token.
Strict metadata validation permits only a newer compatible APK at the fixed
versioned download URL. Checks run independently of chat work. The prompt opens
the browser; package installation and signer validation belong to Android, not
a downloaded runtime-code loader. The same staging operation publishes the APK,
checksum, version manifest, corresponding source and notices.

From 0.6.2 the same lane (`updateWork`) also fetches the signed settings file
`/ota/settings.json` (`RemoteSettings`, `RemoteSettingsStore`), in every build
including Google Play, at most daily and retried after two hours on failure. It is
data only: the envelope's ECDSA signature is checked against the public keys in
`res/raw/ota_keys.txt`, then a strict parser reads a notice, three off-switches and
an update hint, with a sequence number (counted per signing key) and an issue time (counted
across keys, and never later than the phone's own clock) against rollback, and an
expiry. The key list is read and the stored file re-verified on that lane after the screen
is up, so none of it is on the main thread. The screen asks
`MainActivity.activeSettings()` (the last accepted file, or nothing once it has
expired) before drawing the notice cards, which sit in a bounded scrolling area
(`BoundedScrollView`, at most 40% of the height that is left) so that no notice can
push the chat list out of reach, and at the point of action before it starts or retries
an image send, opens a photo or creates a group. It has no path to the engine, the vault, the relay client
or the crypto code. The release process publishes it as a website-only release; see
[the deployment guide](DEPLOYMENT-GUIDE.md#push-settings-over-the-air-no-app-build-no-play-upload)
and [the threat model](THREAT-MODEL.md#signed-settings-changes-without-an-update-062).

From 0.6.3 the official admin's identity can follow the admin to a new phone without a new app version
(`AdminIdentity`, `AdminIdentityStore`, `AdminOnboarding`). `AdminOnboarding.OFFICIAL` still pins the
admin's account, device and identity fingerprint, now the owner's new phone. When the relay presents another
identity for that account (a failed introduction on a sync, or a failed open of the admin chat),
`MainActivity.requestAdminIdentity` fetches `/ota/admin-identity.json` on the update lane, not more often
than every ten minutes and only because of that mismatch. `AdminIdentity.verify` checks the ECDSA signature
against `res/raw/admin_keys.txt` (a key and a signature domain separate from the settings key), the exact
payload fields and the official account; a certificate counts only if its sequence is above the version's
built-in `BUILD_SEQUENCE_FLOOR` and above any certificate already stored (the store re-verifies it at
every load). `AdminOnboarding.adopt` then moves only the pin's device and identity, never the account or the
relay origin, and `store` replaces a saved official-admin contact only when the relay shows exactly the
pinned identity, with a fresh Signal session (`forgetPeer`); any other saved identity is never replaced.
The first message from the new admin device is accepted the same way (`ChatEngine.receive`). See
[the deployment guide](DEPLOYMENT-GUIDE.md#changing-the-admins-phone) and
[the threat model](THREAT-MODEL.md#the-admin-changes-phone-063).

## Account storage and roles

The hosted dev/test deployment runs PostgreSQL on the existing `vanishr-dev` VM
in `vanishr-dev-rg`. Database `vanishr`, table `public.accounts`, stores account
UUID, current unique handle, password verifier or Google subject mapping,
optional display name and server-controlled user type. The Compose `accounts`
named volume is mounted at `/var/lib/postgresql/data`, with PGDATA under `pgdata`.
PostgreSQL is on the private container network with verified TLS; it is not a
public database endpoint or a Firebase user table. Vercel hosts only static
release files and no user database.

`accounts.id` is immutable; changing `handle` preserves the ID. Previous handles
are not retained as rename history and can be reused by another account. Roles
are attached to the UUID: migration V5 defaults all accounts to `USER`, permits
only `USER`/`ADMIN`, and does not automatically promote any username. Migration V6
adds a partial unique index allowing at most one admin and an immutable singleton
`admin_identity` pin for the existing admin UUID. An ambiguous multi-admin upgrade
fails rather than selecting an owner. Empty installations require an explicit
database-operator pin; account creation never grants admin access.

Only the pinned account can hold the role. Revocation does not release or transfer
the pin, and deleting/changing that UUID or replacing/removing the pin is rejected.
The authenticated `/account/type` read is self-only and validates the role against
the pin in one query;

Migration V7 adds owner-scoped admin introductions for new registrations only.
Migration V10 timestamps those introductions so the admin receives the newest
enrolled accounts first. The Android client persists each server-authorized
introduction during background sync, so both sides see the direct chat before
either participant sends a message.
Both participants discover the same relationship, but clients do not assign roles.
The signed Android app pins the official service origin, admin account/device
and public fingerprint. Its default admin conversation needs no manual prompt;
the admin side initially trusts relay enrollment for the new account's binding.
Existing or changed peer identities are never silently replaced.

The admin directory is displayed in pages of 64. Only an opened/incoming
conversation allocates peer trust and Signal state on the admin device; the
current page is cached in the account's encrypted vault. Contact removal leaves
a local dismissal so refreshes cannot silently re-add it. Automatically pinned
direct chats are distinct from independently verified contacts: private profile
photos and groups retain their original verification requirements, while presence
(Online, Typing, Last seen) is shared in the automatic admin chat from 0.5.8
only while its pinned identity still validates. No email directory, AI service or plaintext-message
access is added.

Encrypted queued messages/media and bounded session/presence records are held
in nonpersistent Redis, not in the account table. Private keys and retained chat
content remain in the Android client's Keystore-protected encrypted vault.

## Content flow

1. Each client creates an identity locally, registers only its public key, and
   uploads a bounded batch of public one-time/signed/Kyber prekeys.
2. Users find each other by username and compare safety numbers over an independently
   authenticated channel. The app pins the public identity. No automatic TOFU.
3. Sender claims a recipient prekey bundle and asks libsignal to establish a
   session. One-time bundles are consumed atomically. Updated senders can use
   a recipient-published, bounded PQXDH fallback if the one-time pool is empty;
   absent/expired keys still fail closed. Identity verification is unchanged.
4. An authenticated inner envelope binds sender/recipient/device IDs, message
   ID, expiry mode, sent timestamp, absolute deadline and any image descriptor.
5. Signal encryption and the durable encrypted outbox commit together with
   updated ratchet state. Retries resend exactly that ciphertext and identifier.
6. The relay validates bounds and authorization but never interprets content.
   All Redis payload writes use an expiry in the same operation.
7. Recipient decrypts and validates the envelope locally, stores protected local
   content and ratchet state in one atomic transaction, then acknowledges delivery.
8. Timed payloads/blobs are deleted from Redis on delivery. View-once payloads
   are deleted on read. All payloads and receipts expire at the hard deadline.
9. Opening a photo (a normal one directly, a view-once one after an explicit confirmation
   that consumes it) decrypts it in memory and shows it full screen
   ([PhotoViewer](../android/app/src/main/java/app/vanishr/android/PhotoViewer.java)).
   Normally the decrypted bytes are wiped as soon as the bitmap is decoded. For the
   verified official-admin account only (`AdminOnboarding.verifiedAdmin()`: user id, device
   id and this phone's identity key must all match the pin in the signed app, because the
   relay supplies the user id at sign-in), the viewer keeps them until it closes so that a long
   press can write them, after a confirmation, to the shared gallery
   ([SafeImages](../android/app/src/main/java/app/vanishr/android/SafeImages.java)
   `saveToGallery`, Android 10 or later). See the
   [threat model](THREAT-MODEL.md#photo-viewer-and-the-admins-save-option-060).

## Group flow

GroupDirectory serializes membership mutations and validates capacity, roles and
device bindings. GroupMessages stores one shared ciphertext/blob with independent
recipient receipts in memory-only Redis. The relay never imports client crypto.
GroupChat retains encrypted group state inside the existing account vault and
uses official libsignal SignalGroup sender keys scoped to group/epoch/sender.

The owner pins invitee identities; invitees pin the owner and explicitly accept
the trust model. Owner-authenticated roster digests and titles, then sender-key
distributions, travel over pairwise Signal sessions. Membership changes rotate
epochs and pause sending until the owner's approval is available. New members
receive no old epoch keys. Batched controls/prekey claims bound request work;
one generic wake can represent many queued changes. Only the selected current
account can access its groups; sign-out parks them with its existing keys/outbox.

MediaStore ID pagination reads thumbnail pages on demand without a fixed photo
count limit. Only a tapped original is read and streamed as 16 KiB chunks; the
relay never receives a gallery archive or plaintext photo metadata. Grid cells
are recycled, the thumbnail cache is bounded, and only one original is assembled
at a time (current memory-safety maximum 64 MiB, display edge at most 4096 pixels).
No received-photo disk files are written. The foreground notification's End access
action, viewer lock, sign-out, role/identity changes and hard session/packet expiry
end access; Android does not restart a stopped session automatically. The local
post-0.4.2 client permits an active owner service to continue after the
owner locks the phone, with a redacted lock-screen notification.
New acceptance/startup still requires unlock. The normal chat vault
remains closed, and losing a secure screen lock or required Android permissions
ends the session. The immutable published 0.4.2 APK is not changed by this work.

## Profile and contact names

An account has an immutable UUID, a mutable globally unique username and an optional
owner-chosen shared display name. The latter two are ordinary server-visible account
metadata, not E2EE message content. Both update APIs derive ownership from the device
session, reject target IDs in the body and apply bounded validation/rate limits.
Changing either field leaves device IDs, identity keys, sessions and messages intact.
Password login uses the current username; Google retains its stable subject mapping.

An optional private nickname is stored under `contact-name/<peer UUID>` only in the
current account's encrypted local vault. It overrides the displayed contact name for
that account alone. Shared profile refresh is by peer UUID, not the former username,
and never overwrites the nickname or pinned identity. At most ten contacts and the
current account are refreshed every thirty seconds while the app synchronizes.
An old username can be claimed by another account, but cannot redirect a saved chat.

## Account backup (opt-in)

Backup is off by default and covers only independently verified contacts and their
private nicknames; never keys, sessions, messages, photos or credentials. Details and
limits are in [ENCRYPTION.md](ENCRYPTION.md#8-account-backup-opt-in).

```mermaid
flowchart LR
    V[Open app + unlocked vault] -->|seal contacts with recovery key| B[Sealed blob + short-lived token]
    B --> S[BackupService: dataSync foreground service]
    S -->|HTTPS PUT /account/backup| R[Relay: one opaque blob per account, 90-day TTL]
    R -->|GET after sign-in + recovery key| N[New phone: authenticate, validate, re-check identities]
```

The service can only be started while the app is visible (Android restricts foreground
services started from the background), so automatic refresh happens when the app opens
and a backup is due. The vault closes when the app is backgrounded, which is why the blob is
sealed first and the service holds no key. Restore pins a contact only when the relay still
reports the identity the user verified earlier.

## Client threading and the open vault

The main thread only builds and updates views. Everything else runs on single-thread
lanes with one job each, so a slow network call can no longer sit in front of a tap:

| Lane | Does | Does not |
|---|---|---|
| `work` | sync, sending, sign-in/out, opening the vault, introductions for contacts not yet saved, other user actions | prepare what a screen shows |
| `reader` | decrypts the open chat's text (and, ahead of time, the newest messages of the chats likeliest to be opened next), commits that screen's read receipts as one write, checks the presence header | use the network or Signal sessions |
| `previewReader`, `imageWork` | load avatars and photo tiles separately from text; import and prepare picker previews independently of sync | use the network or Signal sessions |
| `photoWork`, `updateWork` | owner photo requests; the update feed check | anything else |

Signal sessions and ratchet state stay on the `work` lane because libsignal state is
not designed for concurrent use. Vault writes remain serialized by the vault's monitor.

Tapping a chat opens it from local state: a saved contact, verified or the automatic
admin chat, is re-checked on the main thread against the saved identity, the admin pin
and the block list only. A contact this phone has never saved still needs its
introduction over the network on the `work` lane. User actions are counted while they
wait. A running sync yields between durable steps, including within receipt, outbox,
status and group batches. It retains progress and resumes behind the queued actions;
it does not cancel the request already in flight.

A conversation is loaded newest first, a few messages at a time (0.6.1; the stages changed in 0.7.2). The reader lane
lists the chat once, then prepares it in stages: the first is the newest 14 messages that are not drawn yet (of any kind),
the next ones 12 each. A stage reads the words of its text messages (from memory when they are there, see below), records
their read receipts as one write and is shown; the next stage is asked for once that one is on the screen and 24 ms
later, behind whatever else the lane has to do, so frames are drawn between stages and presence and avatar reads are never
held up by a long history. Nothing older than what has been prepared is drawn before its turn, except the rows that are
drawn already, and an album is drawn whole. A refresh with nothing new to read (a receipt, a reaction) is one stage. Only
the newest 100 messages are prepared when a chat opens; older ones load when the user scrolls up to
them, and the message the user was looking at stays where it is while they are added
above it. A message received during a sync can be shown as soon as it is stored, not after
the rest of the pass has finished. Incoming bursts coalesce refreshes for the open
conversation instead of redrawing it for events in other chats. The
message list is a `ChatScroll` that keeps the bottom of its content where it was when its
own height changes, so the keyboard pushes the newest messages up with the composer. The
chat's expiry tick only walks the rows when one is due, and parsed message records are
kept while their stored bytes are unchanged (ids, deadlines and states only, never content),
so listing, purging and syncing a chat of hundreds of messages does not parse them again.

On opening the app, the logo and a horizontal indeterminate bar take the place of
the loading copy. The app replaces that screen as soon as the protected local
state is ready; there is no minimum display time and ordinary startup does not
wait for relay sync. Storage and sign-in errors still have their own screens.
Back from a conversation reattaches the existing conversation list with its
search and scroll position intact. Changed contacts, groups and unread counts
are reconciled from local state. The detached list is foreground-only and is
dropped when the vault closes, just like the open conversation.

A reaction changes that message's pill on tap, not its text, photos or the rest
of the chat. The work lane still verifies and commits the reaction and encrypted
outbox before upload. A choice that cannot be committed is rolled back; a saved
choice is not a delivery confirmation. The chat wallpaper is one original
vector rendered once into a shared 144 × 144 px tile (81 KiB of pixel memory);
Android repeats it behind the viewport without decoding a full-screen image.
Photo confirmation and the sending tile reuse one prepared bitmap; pressing Send
does not decode the selection again. Both the first photo and later album pages
are decoded off the UI thread after the same expiry and access checks. Navigation
and backgrounding discard results for a screen that is no longer current.

The open vault serves reads from an immutable snapshot of the last committed state,
so a read never waits for an encrypted commit on another thread. A transaction still
sees its own uncommitted writes; other threads see them only after the commit has
persisted. Replaced or removed records are zeroed after readers have finished with
them. Every Keystore operation (opening, sealing, decrypting content) checks that the
phone is unlocked each time; reads of the already-open in-memory records reuse a
successful check for at most 250 ms. See the
[threat model](THREAT-MODEL.md#responsiveness-and-the-open-vault).

The store is one encrypted file, written whole at every commit. Until 0.7.0 the
Android Keystore encrypted all of it, and the Keystore moves data in small pieces:
on the test emulator that cost about a quarter of a second for each megabyte, for
every commit and again for opening the store, so a reaction or a received photo
took seconds once the phone held a few megabytes of pictures. From 0.7.1 the file
is encrypted in the app with AES-256-GCM under a random data key, and only that
32-byte key is wrapped by the same Keystore key (`VaultEnvelope`, `AndroidVault`).
A commit then costs milliseconds whatever the size (40 ms for 4 MB on the emulator).
The first opening after an update reads the old file and writes the new format at
once; an older build cannot read the new file and fails closed. Per-message
content keys are unchanged. See the
[threat model](THREAT-MODEL.md#a-faster-protected-store-and-photos-fetched-together-071).

Receiving several photos no longer waits for the network once for each of them. A
sync fetches the encrypted pictures of its batch up to three at a time, ahead of
the message being handled (`MediaPrefetch`), while each message is still checked,
decrypted and stored one at a time on the `work` lane in the order it came. An
early download is only a head start: it starts for a message that has passed the
checks made before a fetch, never renews the session, and if it fails the
ordinary download is made as before. A picture that sits above the screen and
takes its real shape once it is decoded no longer moves the messages being read.

Reading the words of a chat no longer asks the Keystore for every message every time it is opened (0.7.2). Each message
has its own Keystore key, so the words of a chat of a hundred messages cost a hundred Keystore calls, about 17 ms each on
the test emulator and more on a phone whose keys are in a separate chip, and again at every opening. The engine now keeps the
words of the messages it has read lately, and of those it has just stored, in memory (`MessageWords`, used through
`ChatEngine.words`): bounded, checked against the stored sealed record on every use, never given back at or after a deadline (and dropped at the
next tick of the screen, listing or purge after it), dropped when the record changes or goes, and when the engine is closed, which is when the app
leaves the screen. A read that is under way when its message is erased or evicted, or the engine closed, keeps nothing (`MessageWords.ticket`). While the
chat list is on the screen the reader lane also reads ahead, a chat at a time, the newest 14 text messages of the two chats
likeliest to be opened next (unread first, then most recent; muted ones last), marking nothing read. The first screen of a chat
that was read ahead, or opened before, is drawn without a Keystore call. See the
[threat model](THREAT-MODEL.md#the-words-of-messages-kept-in-memory-and-a-chat-that-opens-at-once-072).

## The look of the app (0.7.2)

The screens are built in code, and every view takes its colors when it is built, so the look is chosen before anything is built. `Palette`
holds the numbers of the two looks (light, which is what the app always was, and dark) and `Ui` copies the look in use into its color fields
(`Ui.configure`, called first thing in `MainActivity.onCreate` and `RemotePhotosActivity.onCreate`, which then set the theme
`Theme.Vanishr.Light` or `Theme.Vanishr.Dark`). Which look is in use is what the person chose under *Theme* in My profile (System, Light or
Dark, kept in the `preferences` file under `theme`), and until they choose, whether the phone is in its dark mode. A change of look is made by
recreating the activity: the sheet is closed, the choice is kept and the screen is built again, so there is no repaint of views already made and no
cache of colors that could be stale (the chat wallpaper is the one cached drawing, one tile per look). Where the light look had one color, the
dark look has two when it has to: `accent` (text and icons) against `primary` (a fill that carries white), and the `*Fill` colors of the unread
count and the swipe buttons. `PaletteTest` holds each text and fill of the dark look to a contrast of 4.5 to 1, holds the light look to its old
values, and checks that `themes.xml` says what the palette says. The window that is drawn before the activity chooses is the dark one when the
phone is in its dark mode (`values-night`); a person who chose dark on a phone that is in its light mode may see the light window for a moment
as the app starts, and one who chose light on a phone in its dark mode the dark one. A change of look is a restart of the screen, so it drops what the
screen holds as leaving the app does (the open chat, the composer, and what is waiting to be sent, including a message that failed and waits for Retry).
Nothing about the look is secret or sent anywhere. The startup bar (`FlowBar`) draws its own light from the clock each
frame, round after round with no pause, so it keeps flowing when the phone's animations are switched off, and also when a person has asked for them to be
removed; it always crosses from left to right and a screen reader is told only "Opening Vanishr".

## The chat list (0.7.2)

The home screen's list is drawn from one reading of what the phone holds (`ChatListContents`): the contacts and groups, the mutes, the pins and unread
marks, and a `ChatListModel.Summary` for every chat. The summaries come from `ChatEngine.chatSummaries()`, a single pass over the live entry records that
the unread counts already read, so it makes no Keystore call and cannot tell what a message says: for each chat it knows how many live messages there are,
how many incoming ones are not read yet (and whether the newest of those is a photo or a view-once message), when the newest message was written, whether it
came or went and how far an outgoing one got, and when the next one vanishes. `ChatListModel` (plain Java, with JVM tests) turns a summary into what a row
says: the line under the name (a small fixed vocabulary), the time ("14:05", "Yesterday", a weekday, a date), the countdown (shown in the last hour only),
which chats pass a filter chip (All, Unread, Groups, Muted), and the order (pinned chats first, at most three; then the newest message first, chats with no
message last and ties in the order given). With *Show details in the chat list* off (`list-details` in the plain `preferences` file) the order is the plain
one (groups, then contacts by name, pinned first still) and the rows show names and counts only.

`MainActivity` plans the rows (`planRows`) and draws them by one of two paths. If the rows are the same rows (`RowKey`: the chat, its name, whether it is muted,
pinned, under review, and whether details are on) and the directory has not changed, the views that are there are told what they now say (`bindRow`), and if
the order is another (a message made a chat the newest) they are put in it: `moveRows` takes each row and its divider out and puts them back, and nothing is made.
That keeps the list's scroll position and its rows' views, and it is what makes going back to the list after sending a message cost no more than a change of
a count. Otherwise (a contact added, removed or renamed, a pin or a mute changed, the details switched) the rows are built again. In both, when the phone's
animations are on, a row that was somewhere else is placed where it was before the first frame and glides to its place, a new one fades in and a count that
rose bounces (`ListMotion`;
`playMotion` records the tops of the rows before and compares them after the layout, inside a pre-draw listener, so nothing jumps). A tick of the screen
(`expiryTick` calling `tickChatList`) moves the times and countdowns on with the clock, and reads the list again, on the reader lane, when the next message in
it vanishes. A row is the chat's avatar, a column with the name over its line, and a column with the time over the count (or the dot of a mark, or the pin);
the name's view is a direct child of the column that is a child of the row, which is how the screen's tests and the swipe actions find a row. A row's count badge
and its countdown (icon and text) are made the first time the row has one (`badgeOf`, `showCountdown`), so the many rows that have neither stay cheap to build;
a row's parts are wrap-content with minimum heights, so a large font grows a row instead of cutting its text, and the line and the countdown carry spoken
descriptions (`RowText.spoken`, `ChatListModel.countdownSpoken`). The line also says "Not sent" for a newest outgoing message that failed, and how far a
group message got, both from the records' states alone (`ChatListModel.Delivery`).

Pins and unread marks are records in the encrypted store (`pinned/<chat id>`, `unread-mark/<chat id>`, the value `true`) beside `muted/<id>`: preferences kept
on this phone, never sent, not in the backup, erased with the account, and removed with the chat. A mark is taken off where a chat is shown
(`conversation(peer)`), which every way into a chat passes (a row, a notification, an invitation), and by *Mark as read* (`ChatEngine.markChatRead`, which reads
every new message that is not view-once, including those that opening would not have drawn, and queues their receipts). A long press chooses a chat; a bar takes
the toolbar's place and acts on all that are chosen (Pin or Unpin, Mute or Unmute for contacts, Mark as read or unread, and More: Clear chat and Remove contact,
each asked about first, naming up to three of the chats, for one chat or for several). Every time the rows are planned, a chat that is not among them (hidden by a
chip or a search, or gone) is dropped from the choice. While chats are chosen the rows' swipe actions are locked (`SwipeActions.Group.lock`), a sideways pull on
a row is swallowed instead of ending as a touch on it, and Back, the close button or choosing nothing again leaves the choice before it leaves the screen. See the [threat model](THREAT-MODEL.md#the-chat-list-latest-activity-first-a-line-under-each-name-pins-marks-and-selection-072).

## Retention semantics

Expiry modes: `VIEW_ONCE`, `HOUR_1`, `HOURS_6`, `HOURS_24`. Client expiry starts
when it encrypts, so offline queueing consumes lifetime. Server acceptance can
only shorten the allowed remaining lifetime, never extend it past 24 hours.
The encrypted envelope independently authenticates the deadline; a dishonest
relay cannot extend local lifetime simply by editing routing metadata.

Images are limited to 2 MiB after on-device normalization; encrypted blobs are
held in Redis rather than persistent object storage. Detached uploads expire
after at most five minutes. Attaching a blob atomically gives it the message's
deadline. Recipient-only authenticated downloads have no public permanent URL.

Receipts contain no content and remain until the original deadline. Read receipts
are relay assertions, not independently signed proofs. A dishonest relay can
fake them; a malicious recipient can retain content regardless of expiry.

## Availability and limits

The MVP intentionally uses a single relay/Redis instance, one device per account,
300 local content entries (each one encrypted record pair plus its own hardware key; a
phone that is full, or whose encrypted store has passed 16 MB, makes room by itself by
removing the messages that would expire soonest among those already read or sent, never
an unread or unsent one, so a chat does not stop), 2 MiB images, 16 KiB UTF-8 text, bounded prekey batches,
and bounded IP/account/device rate limits. Foreground polling every 15 seconds
backs up WSS wake-ups. FCM is optional and generic; credentials must be supplied.
An authenticated existing session can queue encrypted outgoing content offline.
Starting a new session requires online public-prekey retrieval.
Updated recipients publish a signed last-resort key for at most 30 days,
rotating after about seven foreground days. The server never creates that key;
the receiving app must first update and open to publish it. This permits
first-contact encryption while the recipient is offline, not immediate delivery
or unlimited offline availability. The protected store bounds fallback replay
markers to 1,024 per account through their associated key deadline plus 24 hours.

No background decryption occurs while the vault is closed. Notification
navigation does not change that boundary: an opted-in FCM payload carries only
a generic event and opaque expiring reference. After unlock, the app resolves it
through the authenticated relay, syncs and validates the specific local message
and conversation trust before opening the chat. Invalid/stale references return
to the list, and view-once content still needs explicit Open. The relay keeps
one bounded mapping per device, not a public chat identifier in the push.

Devices offline for 24 hours lose expired pending content. One-time public keys
also expire after 24 hours; the separate fallback can outlast that window but
does not extend any message lifetime. Redis restart
loses pending delivery and tokens by design. PostgreSQL persists only minimal
accounts/devices/public keys and group membership metadata, plus the opaque encrypted
backup blob of users who opt in. There is no message
recovery, history search, server-side media decoding, reactions, calls or cloud
chat backup. The only backup is the opt-in contacts backup above, which cannot restore a
conversation. A 200-member limit is not a load guarantee; full multi-device load
and independent group-protocol integration review remain release requirements.

## Operational boundaries

Production startup checks TLS, disabled Redis AOF/snapshots, bounded memory,
no-eviction policy and no replication. Those checks do not audit the host:
disable Docker/VM/host swap, hibernation, core dumps, packet capture, backups of
ephemeral RAM, request-body logging, proxy access logs and APM payload collection.
Logical deletion is not a provable physical wipe. Use read-only non-root
containers and secret management; review the deployment before real use.