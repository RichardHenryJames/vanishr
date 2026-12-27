package app.vanishr.android;

import android.content.Context;
import app.vanishr.crypto.*;
import okhttp3.WebSocket;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

import static app.vanishr.android.RelayApi.JSON;

final class ChatEngine implements AutoCloseable {
    static final String USERNAME_PATTERN = "[a-z0-9_-]{3,32}";
    static final String USERNAME_HINT = "Use 3-32 lowercase letters, numbers, underscores or hyphens";
    /** Marks a saved contact that came from a nearby match and has not been verified by comparing safety numbers. */
    private static final String NEARBY = "nearby/";
    /** Marks a stranger from random chat: the contact lasts only as long as the pairing, unless both keep it. Holds the session id. */
    private static final String RANDOM = "random/";
    /** A random stranger this phone left; what still arrives from them is dropped. Holds the time the marker expires. */
    private static final String LEFT = "random-left/";
    /** The relay's alias prefix for people met through Nearby or random chat; shown by nickname, never by username. */
    static final String ALIAS_PREFIX = "irl--";
    static final int MIN_PASSWORD = 12;
    record Account(String origin, String handle, UUID userId, UUID deviceId, String accessToken, long expiresAt, boolean enrolled,
                   String refreshToken, long refreshExpiresAt) {
        Account(String origin, String handle, UUID userId, UUID deviceId, String accessToken, long expiresAt, boolean enrolled) {
            this(origin, handle, userId, deviceId, accessToken, expiresAt, enrolled, null, 0);
        }
        @Override public String toString() { return "Account[redacted]"; }
    }
    record Token(UUID userId, UUID deviceId, String accessToken, long expiresAt, String refreshToken, long refreshExpiresAt) {
        Token(UUID userId, UUID deviceId, String accessToken, long expiresAt) { this(userId, deviceId, accessToken, expiresAt, null, 0); }
        @Override public String toString() { return "Token[redacted]"; }
    }
    record Refresh(String refreshToken, String nextRefreshToken) { @Override public String toString() { return "Refresh[redacted]"; } }
    record Renewal(String token, String next, long expiresAt) { @Override public String toString() { return "Renewal[redacted]"; } }
    record Login(String handle, String password, UUID deviceId) { }
    record GoogleRequest(String challengeId, String idToken) {
        @Override public String toString() { return "GoogleRequest[redacted]"; }
    }
    record GoogleResponse(Token session, String handle) { }
    record DeviceRegistration(UUID deviceId, byte[] identityKey, boolean replaceExisting) { }
    record Peer(UUID userId, UUID deviceId, String identityKey, String name, String handle, String profileName) {
        Peer(UUID userId, UUID deviceId, String identityKey, String name) { this(userId, deviceId, identityKey, name, null, null); }
        String username() { return handle == null ? name : handle; }
    }
    record Username(UUID userId, String handle) { }
    record UsernameChange(String handle) { }
    record Profile(UUID userId, String handle, String displayName, boolean masked) {
        Profile(UUID userId, String handle, String displayName) { this(userId, handle, displayName, false); }
    }
    record ProfileChange(String displayName) { }
    record Contact(UUID userId, UUID deviceId, String identityKey) { }
    record KeyCount(int remaining, boolean fallbackSupported, int fallbackKeyId, long fallbackExpiresAt) {
        KeyCount(int remaining) { this(remaining, false, 0, 0); }
    }
    record FallbackKey(PublicBundle key, long expiresAt) { }
    record Send(UUID id, UUID recipientId, UUID recipientDeviceId, ChatEnvelope.Expiry expiry, long expiresAt,
                int type, byte[] ciphertext, UUID mediaId) { }
    record Incoming(UUID id, UUID senderId, UUID senderDeviceId, UUID recipientId, UUID recipientDeviceId,
                    ChatEnvelope.Expiry expiry, long createdAt, long expiresAt, int type, byte[] ciphertext, UUID mediaId) { }
    record Outbox(Send message, byte[] media) { }
    record Status(UUID id, String state, long expiresAt) { }
    record Entry(UUID id, UUID peerId, long expiresAt, ChatEnvelope.Expiry expiry, boolean outgoing, boolean image, String state, UUID keyOwner,
                 UUID groupEpoch, long groupRevision, UUID senderId, boolean edited, String reactionMine, String reactionTheirs, PhotoInfo photo) {
        Entry(UUID id, UUID peerId, long expiresAt, ChatEnvelope.Expiry expiry, boolean outgoing, boolean image, String state, UUID keyOwner,
              UUID groupEpoch, long groupRevision, UUID senderId, boolean edited, String reactionMine, String reactionTheirs) {
            this(id,peerId,expiresAt,expiry,outgoing,image,state,keyOwner,groupEpoch,groupRevision,senderId,edited,reactionMine,reactionTheirs,null);
        }
        Entry(UUID id, UUID peerId, long expiresAt, ChatEnvelope.Expiry expiry, boolean outgoing, boolean image, String state, UUID keyOwner,
              UUID groupEpoch, long groupRevision, UUID senderId) {
            this(id,peerId,expiresAt,expiry,outgoing,image,state,keyOwner,groupEpoch,groupRevision,senderId,false,null,null);
        }
        Entry(UUID id, UUID peerId, long expiresAt, ChatEnvelope.Expiry expiry, boolean outgoing, boolean image, String state, UUID keyOwner) {
            this(id,peerId,expiresAt,expiry,outgoing,image,state,keyOwner,null,0,null);
        }
        Entry(UUID id, UUID peerId, long expiresAt, ChatEnvelope.Expiry expiry, boolean outgoing, boolean image, String state) {
            this(id, peerId, expiresAt, expiry, outgoing, image, state, null);
        }
        Entry withState(String state) { return new Entry(id, peerId, expiresAt, expiry, outgoing, image, state, keyOwner,groupEpoch,groupRevision,senderId,edited,reactionMine,reactionTheirs,photo); }
        Entry withEdited() { return new Entry(id, peerId, expiresAt, expiry, outgoing, image, state, keyOwner,groupEpoch,groupRevision,senderId,true,reactionMine,reactionTheirs,photo); }
        /** What the list needs to lay a photo out, kept on the entry so that no photo has to be decrypted to know its size or album. */
        Entry withPhoto(PhotoInfo photo) { return new Entry(id, peerId, expiresAt, expiry, outgoing, image, state, keyOwner,groupEpoch,groupRevision,senderId,edited,reactionMine,reactionTheirs,photo); }
        /** {@code mine} is this phone's own reaction; otherwise the conversation's other party's. A null emoji removes it. */
        Entry withReaction(boolean mine, String emoji) {
            return new Entry(id, peerId, expiresAt, expiry, outgoing, image, state, keyOwner,groupEpoch,groupRevision,senderId,edited,
                    mine ? emoji : reactionMine, mine ? reactionTheirs : emoji, photo);
        }
        /** The album this photo belongs to, or null: a photo that is not part of one, a view-once photo, or an album that makes no sense. */
        ChatEnvelope.Album album() { return photo == null || !image || expiry == ChatEnvelope.Expiry.VIEW_ONCE || photo.album() == null || !photo.album().valid() ? null : photo.album(); }
    }
    /**
     * The size a photo says it has (0 when unknown, as for a message from an earlier app), the album it says it is in, and whether it is a
     * reply. A photo is not decrypted when a chat is listed, so what the list needs to lay it out is kept here: numbers and a flag, never
     * words. What a reply quotes is message content, so it stays in the sealed message with the rest of the words and is read from there.
     */
    record PhotoInfo(int width, int height, ChatEnvelope.Album album, boolean quotes) {
        PhotoInfo(int width, int height, ChatEnvelope.Album album) { this(width, height, album, false); }
        static PhotoInfo of(ChatEnvelope.Attachment attachment, ChatEnvelope.Reference reference) {
            return attachment == null ? null : new PhotoInfo(attachment.width(), attachment.height(), attachment.album(), reference != null);
        }
    }
    record Content(ChatEnvelope envelope, byte[] image) { }
    record Ack(UUID id, long expiresAt, String action) { }
    /**
     * What a receipt the relay refused is turned into: kept, never sent again, and removed at its deadline like any receipt. The relay
     * answers "not found" both when it no longer has the message and while the two accounts cannot interact (a block), and in the second
     * case it hands the message over again once they can. A receipt that is still there is what keeps the "seen" marker of that message
     * from being removed with the message when it is removed to make room.
     */
    static final String HELD = "held";
    record NotificationDestination(UUID userId, UUID deviceId, UUID conversationId, UUID messageId, long expiresAt) { }

    /**
     * Messages this phone keeps at once, across every chat. A message is two encrypted records and one hardware key, so this bounds
     * the encrypted storage and the key count; opening a chat only decrypts the newest page, so a long chat does not slow it down.
     * When the phone is full, or its encrypted store is getting large (photos), the messages that would expire soonest are removed to
     * make room, so a chat never stops for want of space; see {@link #makeRoom}.
     */
    static final int MAX_LIVE_MESSAGES = 300;
    private static final long SOFT_STORE_BYTES = 16L << 20, FREED_STORE_BYTES = 4L << 20, SAFE_STORE_BYTES = 28L << 20;
    // Not final so a test can use a small phone; production never changes it.
    int liveLimit = MAX_LIVE_MESSAGES;
    /** Thrown only when every stored message is still unread or waiting to be sent, so none can be removed to make room. */
    static final class CapacityReached extends IllegalStateException {
        CapacityReached() { super("Local message capacity reached"); }
    }

    private final AndroidVault vault;
    private final GroupChat groups;
    private final ProfilePhotos photos;
    private final ContactPresence presence;
    private final AdminOnboarding onboarding;
    private final AccountBackup backup;
    private final AccountSafety safety;
    private Account account;
    private volatile RelayApi api;
    private volatile boolean cancelled;
    private SignalClient signal;
    private WebSocket socket;
    private volatile boolean realtimeReady;
    private volatile long connectionGeneration;
    private long nextConnect;
    private Runnable wake;
    private long nextKeyCheck;
    private long nextProfileCheck;
    private int profileCursor;
    boolean online;
    boolean unverifiedIncoming;

    ChatEngine(AndroidVault vault) throws Exception {
        this(vault, AdminOnboarding.OFFICIAL);
    }

    ChatEngine(AndroidVault vault, AdminOnboarding.Pin adminPin) throws Exception {
        this(vault, adminPin, AccountSafety::new);
    }

    ChatEngine(AndroidVault vault, AdminOnboarding.Pin adminPin,
               java.util.function.BiFunction<ChatEngine, AndroidVault, AccountSafety> safetyFactory) throws Exception {
        this.vault = vault;
        groups = new GroupChat(this,vault);
        photos = new ProfilePhotos(this,vault);
        presence = new ContactPresence(this);
        onboarding = new AdminOnboarding(this, vault, adminPin);
        backup = new AccountBackup(this, vault);
        safety = Objects.requireNonNull(safetyFactory.apply(this, vault));
        if (safety.deletionPending()) {
            try { safety.retryPendingDeletion(); }
            catch (AccountSafety.DeletionPendingException pending) {
                // The retry UI needs an engine, but account sessions and Signal must remain unopened.
                safety.retainPendingFailure(pending);
                return;
            }
        }
        if (safety.deletionCompleted()) return;
        account = read("account", Account.class);
        if (account != null) {
            useApi(new RelayApi(account.origin(), account.accessToken()));
            if (!authenticated() && account.accessToken() != null && !account.accessToken().isEmpty()) invalidateToken();
            if (account.enrolled()) api.sessionRefresh(this::refreshSession);
            signal = new SignalClient(account.userId(), vault.accountVault(account));
        }
        purge();
        Map<String, String> protectedRecords = new LinkedHashMap<>();
        for (String prefix : accountPrefixes()) {
            for (String name : vault.names(prefix + "entry/")) {
                Entry entry = read(name, Entry.class);
                protectedRecords.put(prefix + "body/" + entry.id(), AndroidVault.contentAlias(entry.expiresAt(), entry.id(), entry.keyOwner()));
            }
        }
        vault.migrateProtectedRecords(protectedRecords);
    }

    Account account() { return account; }
    GroupChat groups() { return groups; }
    ProfilePhotos photos() { return photos; }
    ContactPresence presence() { return presence; }
    AdminOnboarding onboarding() { return onboarding; }
    AccountBackup backup() { return backup; }
    AccountSafety safety() { return safety; }
    boolean independentlyVerified(UUID userId) { return savedContact(userId) && !onboarding.automatic(userId) && vault.get(NEARBY + userId) == null; }
    /** A contact met through a nearby match: it can chat, but nobody compared safety numbers, so it is not shown or treated as verified. */
    boolean nearbyContact(UUID userId) { return savedContact(userId) && vault.get(NEARBY + userId) != null; }
    boolean automaticConnection(UUID userId) { return savedContact(userId) && onboarding.connected(userId); }
    // Online, typing and last seen follow a normal chat; groups, profile photos and backups still need independent verification.
    boolean sharesPresence(UUID userId) { return independentlyVerified(userId) || automaticConnection(userId); }
    private boolean savedContact(UUID userId) {
        // A saved official admin that is not the pinned identity (the pin moved after it was saved) is not a contact for anything until it is replaced.
        return signal != null && !safety.deletionPending() && !safety.isBlocked(userId) && signal.isVerified(userId)
                && vault.get("contact/" + userId) != null && !onboarding.rotationPending(userId);
    }
    void prepareConversation(Peer peer) throws Exception { safety.requireAllowed(peer.userId()); onboarding.prepare(peer); }
    /** The local half of opening a chat; false means the contact must still be introduced over the network. */
    boolean prepareSavedConversation(Peer peer) throws Exception { safety.requireAllowed(peer.userId()); return onboarding.prepareSaved(peer); }
    boolean realtimeReady() { return realtimeReady; }
    RelayApi groupApi() { return api; }
    private void useApi(RelayApi next) {
        api = next;
        if (cancelled) next.cancelRequests();
    }
    SignalClient groupSignal() { return signal; }
    private boolean accessReady() { return !safety.deletionPending() && account != null && account.enrolled() && account.accessToken() != null && !account.accessToken().isEmpty() && account.expiresAt() > System.currentTimeMillis() + 5000; }
    private boolean remembered() { return !safety.deletionPending() && account != null && account.enrolled() && account.refreshToken() != null && account.refreshToken().matches("[A-Za-z0-9_-]{43}") && account.refreshExpiresAt() > System.currentTimeMillis() + 5000; }
    boolean authenticated() { return accessReady() || remembered(); }
    boolean usesGoogle() { return account != null && vault.get("google-account") != null; }
    UUID activeDeviceId() { return account != null && account.enrolled() ? account.deviceId() : null; }

    String displayName() {
        String saved = read("profile-name", String.class);
        return saved == null ? account.handle() : saved;
    }

    void renameProfile(String name) throws Exception {
        String normalized = validName(name, false);
        if (!authenticated()) throw new SecurityException("Sign in before editing your profile");
        applyProfile(api.call("PATCH", "/account/profile", new ProfileChange(normalized), Profile.class));
    }

    static String validUsername(String value) {
        String handle = value.strip().toLowerCase(Locale.ROOT);
        if (handle.startsWith("@")) handle = handle.substring(1);
        if (!handle.matches(USERNAME_PATTERN)) throw new IllegalArgumentException(USERNAME_HINT);
        return handle;
    }

    private static String validName(String value, boolean allowEmpty) {
        String name = value.strip();
        if ((!allowEmpty && name.isEmpty()) || name.length() > 40 || name.codePoints().anyMatch(Character::isISOControl))
            throw new IllegalArgumentException("Use a name of 1-40 characters");
        return name;
    }

    static void validateProfile(Profile profile, UUID userId) {
        if (profile == null || !userId.equals(profile.userId()) || profile.handle() == null || !profile.handle().matches(USERNAME_PATTERN))
            throw new SecurityException("Profile does not match the account");
        if (profile.displayName() != null && !validName(profile.displayName(), false).equals(profile.displayName()))
            throw new SecurityException("Invalid profile name");
    }

    void applyProfile(Profile profile) throws Exception {
        if (account == null) throw new SecurityException("No active account");
        validateProfile(profile, account.userId());
        Account updated = new Account(account.origin(), profile.handle(), account.userId(), account.deviceId(), account.accessToken(), account.expiresAt(), account.enrolled(), account.refreshToken(), account.refreshExpiresAt());
        vault.transaction(() -> {
            write("account", updated);
            if (profile.displayName() != null) write("profile-name", profile.displayName());
            return null;
        });
        account = updated;
    }

    void renameUsername(String value) throws Exception {
        String handle = validUsername(value);
        if (!authenticated()) throw new SecurityException("Sign in before changing your username");
        Username updated = api.call("PATCH", "/account/username", new UsernameChange(handle), Username.class);
        if (updated == null || !account.userId().equals(updated.userId()) || !handle.equals(updated.handle()))
            throw new SecurityException("Username update did not match");
        applyProfile(new Profile(updated.userId(), updated.handle(), null));
    }

    String privateName(Peer peer) {
        String name = read("contact-name/" + peer.userId(), String.class);
        return name == null ? "" : name;
    }

    void renameContact(Peer peer, String value) throws Exception {
        String nickname = validName(value, true);
        Peer saved = read("contact/" + peer.userId(), Peer.class);
        if (account == null || saved == null) throw new SecurityException("Contact is not saved in this account");
        String display = nickname.isEmpty() ? (saved.profileName() == null ? saved.username() : saved.profileName()) : nickname;
        vault.transaction(() -> {
            if (nickname.isEmpty()) vault.remove("contact-name/" + saved.userId()); else write("contact-name/" + saved.userId(), nickname);
            write("contact/" + saved.userId(), new Peer(saved.userId(), saved.deviceId(), saved.identityKey(), display, saved.username(), saved.profileName()));
            return null;
        });
    }

    void applyContactProfile(UUID userId, Profile profile) throws Exception {
        validateProfile(profile, userId);
        Peer saved = read("contact/" + userId, Peer.class);
        if (account == null || saved == null) throw new SecurityException("Contact is not saved in this account");
        // A discovery alias never replaces what a contact added by username already shows, and a random stranger is never given more than a nickname.
        if (profile.masked() ? vault.get(NEARBY + userId) == null : vault.get(RANDOM + userId) != null) return;
        String nickname = privateName(saved);
        String name = nickname.isEmpty() ? (profile.displayName() == null ? profile.handle() : profile.displayName()) : nickname;
        vault.transaction(() -> {
            write("contact/" + userId, new Peer(saved.userId(), saved.deviceId(), saved.identityKey(), name, profile.handle(), profile.displayName()));
            return null;
        });
    }

    private void refreshProfiles() throws Exception {
        if (System.currentTimeMillis() < nextProfileCheck) return;
        nextProfileCheck = System.currentTimeMillis() + 30_000;
        applyProfile(api.call("GET", "/account/profile", null, Profile.class));
        List<Peer> contacts = savedPeers();
        if (contacts.isEmpty()) { profileCursor = 0; return; }
        int count = Math.min(10, contacts.size());
        for (int index = 0; index < count; index++) {
            Peer peer = contacts.get((profileCursor + index) % contacts.size());
            try { applyContactProfile(peer.userId(), api.call("GET", "/users/id/" + peer.userId() + "/profile", null, Profile.class)); }
            catch (RelayApi.ApiFailure failure) { if (failure.status != 404) throw failure; }
        }
        profileCursor = (profileCursor + count) % contacts.size();
    }

    private static byte[] bytes(Object value) { return JSON.toJson(value).getBytes(StandardCharsets.UTF_8); }
    private <Value> Value read(String key, Class<Value> type) {
        byte[] value = vault.get(key);
        return value == null ? null : JSON.fromJson(new String(value, StandardCharsets.UTF_8), type);
    }

    // Listing a chat, purging and every sync pass read every message record. Parsing them again each time dominated the cost of a
    // long chat, so a parsed record is kept for as long as its stored bytes are exactly the same. It holds ids, deadlines and
    // states only, never message content, and is dropped with the engine.
    private record ParsedEntry(byte[] stored, Entry entry) { }
    private final Map<String, ParsedEntry> parsedEntries = new java.util.concurrent.ConcurrentHashMap<>();
    /** Counts real parses, so a test can show that unchanged records are not parsed again. */
    final java.util.concurrent.atomic.AtomicInteger entryParses = new java.util.concurrent.atomic.AtomicInteger();

    private Entry readEntry(String name) {
        byte[] value = vault.get(name);
        if (value == null) { parsedEntries.remove(name); return null; }
        ParsedEntry cached = parsedEntries.get(name);
        if (cached != null && Arrays.equals(cached.stored(), value)) return cached.entry();
        entryParses.incrementAndGet();
        Entry parsed = JSON.fromJson(new String(value, StandardCharsets.UTF_8), Entry.class);
        parsedEntries.put(name, new ParsedEntry(value, parsed));
        return parsed;
    }

    private void forgetParsedEntries(Collection<String> present) {
        Set<String> names = new HashSet<>(present);
        parsedEntries.keySet().removeIf(name -> name.startsWith("entry/") && !names.contains(name));
        // The words of a message whose record has gone are dropped too, whatever removed it, and those of a message whose deadline has come,
        // whether or not its record has been purged yet.
        Set<UUID> stored = new HashSet<>();
        for (String name : names) {
            try { stored.add(UUID.fromString(name.substring("entry/".length()))); }
            catch (IllegalArgumentException notAMessage) { /* not a message record, nothing to keep */ }
        }
        long now = System.currentTimeMillis();
        readWords.retainOnly(stored, now);
        readWords.dropExpired(now);
    }

    // The words of messages read lately, in memory only and checked against the stored record on every use (see MessageWords). Dropped
    // with the engine, when the record they came from changes or goes, and at the message's deadline.
    private final MessageWords readWords = new MessageWords();

    /** How many messages have their words in memory, and whether one does; for tests. */
    int wordsInMemory() { return readWords.size(); }
    boolean holdsWords(UUID id) { return readWords.holds(id); }
    private void write(String key, Object value) {
        if (safety != null && (safety.deletionPending() || safety.deletionCompleted()))
            throw new SecurityException("Account deletion prevents further writes");
        vault.put(key, bytes(value));
    }

    void login(String origin, String handle, String password, boolean register, boolean replaceExisting) throws Exception {
        safety.requireNotDeleting();
        purge();
        if (usesGoogle()) throw new SecurityException("Use Google sign-in for this account");
        if (account != null && !account.origin().equals(okhttp3.HttpUrl.get(origin).toString()))
            throw new SecurityException("Sign out before switching accounts");
        handle = validUsername(handle);
        if (password.length() < MIN_PASSWORD || password.length() > 64 || password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new IllegalArgumentException("Use a valid handle and a " + MIN_PASSWORD + "-64 character password");
        if (api != null) api.close();
        useApi(new RelayApi(origin, null));
        UUID existingDevice = account == null ? null : account.deviceId();
        Token token;
        try { token = api.call("POST", register ? "/auth/register" : "/auth/login", new Login(handle, password, existingDevice), Token.class); }
        catch (RelayApi.ApiFailure failure) {
            if (register || failure.status != 401 || account == null || account.enrolled()) throw failure;
            token = api.call("POST", "/auth/login", new Login(handle, password, null), Token.class);
        }
        finishLogin(token, handle, existingDevice, replaceExisting, false);
    }

    void loginGoogle(String origin, GoogleSignIn.Challenge challenge, String idToken, boolean replaceExisting) throws Exception {
        safety.requireNotDeleting();
        purge();
        if (account != null && !usesGoogle()) throw new SecurityException("Account linking is not enabled");
        if (challenge.expiresAt() <= System.currentTimeMillis() || !BuildConfig.GOOGLE_WEB_CLIENT_ID.equals(challenge.clientId()))
            throw new SecurityException("Google sign-in challenge expired");
        if (account != null && !account.origin().equals(okhttp3.HttpUrl.get(origin).toString())) throw new SecurityException("Relay changed");
        if (api != null) api.close();
        useApi(new RelayApi(origin, null));
        GoogleResponse response = api.call("POST", "/auth/google", new GoogleRequest(challenge.id(), idToken), GoogleResponse.class);
        finishGoogleLogin(response, replaceExisting);
    }

    void finishGoogleLogin(GoogleResponse response, boolean replaceExisting) throws Exception {
        if (response == null || response.session() == null || response.handle() == null
                || (account != null && !account.userId().equals(response.session().userId())))
            throw new SecurityException("A different Google account was selected");
        finishLogin(response.session(), response.handle(), account == null ? null : account.deviceId(), replaceExisting, true);
    }

    private void finishLogin(Token token, String handle, UUID existingDevice, boolean replaceExisting, boolean google) throws Exception {
        safety.requireNotDeleting();
        if (token == null || token.userId() == null || token.accessToken() == null || token.expiresAt() <= System.currentTimeMillis())
            throw new SecurityException("Invalid authenticated session");
        if (account == null) {
            Account saved = read(AndroidVault.savedAccountPrefix(token.userId()) + "account", Account.class);
            if (saved != null) {
                // The relay has just authenticated this account id, so the sign-in method is not part of the match: an account whose method
                // the relay changed (Google to password, by the operator) must come back with its own device and keys, not as a new identity.
                if (!saved.userId().equals(token.userId()) || !saved.origin().equals(api.origin()))
                    throw new SecurityException("Saved account does not match the authenticated account");
                vault.transaction(() -> {
                    vault.remove("google-account");
                    if (!vault.restoreAccount(token.userId())) throw new SecurityException("Saved account is unavailable");
                    return null;
                });
                account = saved;
                existingDevice = saved.deviceId();
            }
        }
        if (account != null && !account.userId().equals(token.userId())) throw new SecurityException("Account identity changed");
        UUID deviceId = existingDevice == null ? UUID.randomUUID() : existingDevice;
        if (token.deviceId() != null && !token.deviceId().equals(deviceId)) throw new SecurityException("Authenticated device does not match");
        Account signedIn = new Account(api.origin(), handle, token.userId(), deviceId, token.accessToken(), token.expiresAt(), token.deviceId() != null, token.refreshToken(), token.refreshExpiresAt());
        vault.transaction(() -> {
            write("account", signedIn);
            vault.remove("session-renewal");
            if (google) vault.put("google-account", new byte[]{1}); else vault.remove("google-account");
            return null;
        });
        account = signedIn;
        signal = new SignalClient(account.userId(), vault.accountVault(account));
        api.token(token.accessToken());
        if (token.deviceId() == null) {
            Token registered = api.call("POST", "/devices", new DeviceRegistration(deviceId, signal.publicIdentity(), replaceExisting), Token.class);
            if (registered == null || !token.userId().equals(registered.userId()) || !deviceId.equals(registered.deviceId())
                    || registered.accessToken() == null || registered.accessToken().isEmpty() || registered.expiresAt() <= System.currentTimeMillis())
                throw new SecurityException("Authenticated device does not match");
            account = new Account(api.origin(), handle, registered.userId(), deviceId, registered.accessToken(), registered.expiresAt(), true, registered.refreshToken(), registered.refreshExpiresAt());
            api.token(registered.accessToken());
            vault.transaction(() -> { write("account", account); return null; });
        }
        api.sessionRefresh(this::refreshSession);
        safety.authenticatedAccount();
        replenishKeys();
        online = true;
    }

    String identityCode() { return account.userId() + ":" + Base64.getEncoder().encodeToString(signal.publicIdentity()); }

    static String safetyNumber(UUID userId, String identityKey) throws Exception {
        byte[] key = Base64.getDecoder().decode(identityKey);
        if (userId == null || key.length != 33) throw new SecurityException("Invalid public identity");
        String canonical = userId + ":" + Base64.getEncoder().encodeToString(key);
        byte[] digest = java.security.MessageDigest.getInstance("SHA-256").digest(canonical.getBytes(StandardCharsets.US_ASCII));
        StringBuilder number = new StringBuilder();
        for (int index = 0; index < digest.length; index++) {
            if (index > 0 && index % 4 == 0) number.append(' ');
            number.append(String.format(Locale.ROOT, "%02X", digest[index] & 0xff));
        }
        return number.toString();
    }

    String safetyNumber() throws Exception { return safetyNumber(account.userId(), Base64.getEncoder().encodeToString(signal.publicIdentity())); }

    List<Peer> peers() {
        Map<UUID, Peer> combined = new LinkedHashMap<>();
        for (Peer peer : savedPeers()) if (!safety.isBlocked(peer.userId())) combined.put(peer.userId(), peer);
        for (Peer peer : onboarding.peers()) if (!safety.isBlocked(peer.userId())) combined.putIfAbsent(peer.userId(), peer);
        List<Peer> result = new ArrayList<>(combined.values());
        result.sort(Comparator.comparing(Peer::name));
        return result;
    }

    /** One contact without listing every contact; a saved contact wins over an introduction, as in peers(). */
    Peer peer(UUID userId) {
        if (userId == null || safety.isBlocked(userId)) return null;
        Peer saved = read("contact/" + userId, Peer.class);
        if (saved != null) return saved;
        for (Peer introduced : onboarding.peers()) if (introduced.userId().equals(userId)) return introduced;
        return null;
    }

    private List<Peer> savedPeers() {
        List<Peer> peers = new ArrayList<>();
        for (String name : vault.names("contact/")) {
            Peer saved = read(name, Peer.class);
            if (saved != null) peers.add(saved);
        }
        peers.sort(Comparator.comparing(Peer::name));
        return peers;
    }

    Peer findPeer(String username) throws Exception {
        String handle = validUsername(username);
        if (!authenticated()) throw new SecurityException("Sign in before adding a contact");
        Contact contact = api.call("GET", "/users/" + handle, null, Contact.class);
        if (contact == null || contact.userId() == null || contact.deviceId() == null || contact.identityKey() == null)
            throw new SecurityException("Invalid contact response");
        if (contact.userId().equals(account.userId())) throw new IllegalArgumentException("Choose another account");
        safety.requireAllowed(contact.userId());
        safetyNumber(contact.userId(), contact.identityKey());
        Profile profile = api.call("GET", "/users/id/" + contact.userId() + "/profile", null, Profile.class);
        validateProfile(profile, contact.userId());
        return new Peer(contact.userId(), contact.deviceId(), contact.identityKey(), profile.displayName() == null ? profile.handle() : profile.displayName(), profile.handle(), profile.displayName());
    }

    void addPeer(Peer independentlyVerified) throws Exception {
        safety.refresh();
        safety.requireAllowed(independentlyVerified.userId());
        Peer current = findPeer(independentlyVerified.username());
        if (!current.userId().equals(independentlyVerified.userId()) || !current.deviceId().equals(independentlyVerified.deviceId())
                || !current.identityKey().equals(independentlyVerified.identityKey())) throw new SecurityException("Contact identity changed; verify it again");
        vault.transaction(() -> {
            onboarding.manuallyVerified(current);
            signal.verifyPeer(current.userId(), Base64.getDecoder().decode(current.identityKey()));
            write("contact/" + current.userId(), current);
            vault.remove(NEARBY + current.userId());
            vault.remove(RANDOM + current.userId());
            if (!privateName(current).isEmpty()) renameContact(current, privateName(current));
            return null;
        });
    }

    /**
     * Saves someone met through a nearby match. Both people said hi, but nobody compared safety numbers, so the identity the relay shows
     * is pinned as first seen (like any first contact) and marked: it can chat, but it is not verified, and it gets no groups, profile
     * photos, presence or backup until the person verifies it with addPeer.
     */
    Peer addNearbyMatch(UUID userId) throws Exception {
        safety.requireAllowed(userId);
        if (!authenticated()) throw new SecurityException("Sign in before adding a contact");
        Peer saved = read("contact/" + userId, Peer.class);
        if (saved != null) return saved;
        Peer peer = discovered(userId);
        vault.transaction(() -> {
            signal.verifyPeer(userId, Base64.getDecoder().decode(peer.identityKey()));
            write("contact/" + userId, peer);
            write(NEARBY + userId, true);
            return null;
        });
        return peer;
    }

    private Peer discovered(UUID userId) throws Exception {
        Contact contact = api.call("GET", "/users/id/" + userId, null, Contact.class);
        if (contact == null || !userId.equals(contact.userId()) || contact.deviceId() == null || contact.identityKey() == null)
            throw new SecurityException("Invalid contact response");
        safetyNumber(contact.userId(), contact.identityKey());
        Profile profile = api.call("GET", "/users/id/" + userId + "/profile", null, Profile.class);
        validateProfile(profile, userId);
        return new Peer(userId, contact.deviceId(), contact.identityKey(), profile.displayName() == null ? profile.handle() : profile.displayName(),
                profile.handle(), profile.displayName());
    }

    // ---- Random chat: a stranger is a temporary, chat-only contact ----

    boolean randomContact(UUID userId) { return savedContact(userId) && vault.get(RANDOM + userId) != null; }

    UUID randomSession(UUID userId) { return read(RANDOM + userId, UUID.class); }

    List<UUID> randomContacts() {
        List<UUID> found = new ArrayList<>();
        for (String name : vault.names(RANDOM)) {
            try { found.add(UUID.fromString(name.substring(RANDOM.length()))); }
            catch (IllegalArgumentException invalid) { /* not one of ours; it is left alone */ }
        }
        return found;
    }

    /** Saves the stranger a random pairing introduced, or returns null when this person is already a contact of their own. */
    Peer addRandomPeer(UUID userId, UUID session) throws Exception {
        safety.requireAllowed(userId);
        if (!authenticated()) throw new SecurityException("Sign in before adding a contact");
        Peer saved = read("contact/" + userId, Peer.class);
        if (saved != null && vault.get(RANDOM + userId) == null) return null;
        Peer peer = discovered(userId);
        vault.transaction(() -> {
            signal.verifyPeer(userId, Base64.getDecoder().decode(peer.identityKey()));
            write("contact/" + userId, peer);
            write(NEARBY + userId, true);
            write(RANDOM + userId, session);
            vault.remove(LEFT + userId);
            return null;
        });
        return peer;
    }

    /** Both chose to stay in touch: the stranger becomes a chat-only contact like a nearby match. */
    void keepRandom(UUID userId) throws Exception {
        vault.transaction(() -> { vault.remove(RANDOM + userId); return null; });
    }

    /** The pairing is over: the chat and the contact are removed, and what still arrives from them is dropped for a day. */
    void leaveRandom(UUID userId) throws Exception {
        Peer peer = read("contact/" + userId, Peer.class);
        vault.transaction(() -> { write(LEFT + userId, System.currentTimeMillis() + 86_400_000L); return null; });
        if (peer != null && vault.get(RANDOM + userId) != null) forget(peer);
        else vault.transaction(() -> { vault.remove(RANDOM + userId); return null; });
    }

    private boolean leftRandom(UUID userId) throws Exception {
        Long until = read(LEFT + userId, Long.class);
        if (until == null) return false;
        if (until > System.currentTimeMillis()) return true;
        vault.transaction(() -> { vault.remove(LEFT + userId); return null; });
        return false;
    }

    void clearChat(UUID peerId) throws Exception {
        if (account == null || peers().stream().noneMatch(peer -> peer.userId().equals(peerId)))
            throw new SecurityException("Contact is unavailable");
        for (String name : vault.names("entry/")) {
            Entry entry = read(name, Entry.class);
            if (entry == null) continue;
            if (entry.groupEpoch() == null && peerId.equals(entry.peerId())) erase(entry, null);
        }
        // What was marked unread has nothing left to be unread about.
        vault.transaction(() -> { vault.remove("unread-mark/" + peerId); return null; });
    }

    /**
     * The chats the person has muted. A mute is a preference kept on this phone, in the encrypted store with the contact: it is never
     * sent anywhere, is not in the encrypted backup, and is removed with the contact. It changes how the list shows a chat's unread
     * count; it cannot silence the phone's alert, which says only "New message" and does not know which chat it is for.
     */
    Set<UUID> mutedChats() {
        Set<UUID> muted = new HashSet<>();
        for (String name : vault.names("muted/")) {
            try { muted.add(UUID.fromString(name.substring("muted/".length()))); }
            catch (IllegalArgumentException invalid) { /* not one of ours; it is left alone */ }
        }
        return muted;
    }

    void mute(UUID peerId, boolean muted) throws Exception {
        if (account == null || peer(peerId) == null) throw new SecurityException("Contact is unavailable");
        vault.transaction(() -> {
            if (muted) write("muted/" + peerId, Boolean.TRUE); else vault.remove("muted/" + peerId);
            return null;
        });
    }

    /**
     * What the chat list knows about every chat, from the stored message records alone: whether something is new and of what kind, the time of
     * the newest message, how far an outgoing one got, when the next one vanishes. One pass over the records the list already reads to count
     * unread messages; nothing is decrypted, so it costs no Keystore call and tells nothing of what a message says.
     */
    Map<UUID, ChatListModel.Summary> chatSummaries() {
        Map<UUID, ChatListModel.Builder> builders = new HashMap<>();
        visitLiveEntries(null, entry -> builders.computeIfAbsent(entry.peerId(), id -> new ChatListModel.Builder()).add(new ChatListModel.Message(
            entry.expiresAt() - entry.expiry().milliseconds, entry.expiresAt(), entry.outgoing(), entry.image(),
            entry.expiry() == ChatEnvelope.Expiry.VIEW_ONCE, entry.state())));
        Map<UUID, ChatListModel.Summary> summaries = new HashMap<>();
        builders.forEach((id, builder) -> summaries.put(id, builder.build()));
        return summaries;
    }

    /**
     * The chats the person pinned to the top of the list, and the chats they marked as unread. Like a mute, each is a preference kept on this
     * phone in the encrypted store with the chat: never sent anywhere, not in the encrypted backup (a restored account has none), and
     * removed with the chat when it is removed, blocked or left.
     */
    Set<UUID> pinnedChats() { return chatSet("pinned/"); }

    Set<UUID> unreadMarks() { return chatSet("unread-mark/"); }

    private Set<UUID> chatSet(String prefix) {
        Set<UUID> chats = new HashSet<>();
        for (String name : vault.names(prefix)) {
            try { chats.add(UUID.fromString(name.substring(prefix.length()))); }
            catch (IllegalArgumentException invalid) { /* not one of ours; it is left alone */ }
        }
        return chats;
    }

    private boolean chatExists(UUID chatId) { return peer(chatId) != null || groups.get(chatId) != null; }

    /** Pins or unpins a chat. Returns false, and changes nothing, when it is to be pinned and three are pinned already. */
    boolean pin(UUID chatId, boolean pinned) throws Exception {
        if (account == null || !chatExists(chatId)) throw new SecurityException("Chat is unavailable");
        return vault.transaction(() -> {
            if (!pinned) { vault.remove("pinned/" + chatId); return true; }
            Set<UUID> now = pinnedChats();
            long existing = now.stream().filter(this::chatExists).count();
            if (!ChatListModel.canPin((int) existing, now.contains(chatId))) return false;
            write("pinned/" + chatId, Boolean.TRUE);
            return true;
        });
    }

    void markUnread(UUID chatId, boolean marked) throws Exception {
        if (account == null || !chatExists(chatId)) throw new SecurityException("Chat is unavailable");
        vault.transaction(() -> {
            if (marked) write("unread-mark/" + chatId, Boolean.TRUE); else vault.remove("unread-mark/" + chatId);
            return null;
        });
    }

    /**
     * Marks a chat read without opening it: what opening it would do, in one commit. The mark goes, and the messages that are new are read, which
     * sends their read receipts as opening the chat does. A view-once message is read only by viewing it, so it stays as it is.
     */
    void markChatRead(UUID chatId) throws Exception {
        if (account == null || !chatExists(chatId)) throw new SecurityException("Chat is unavailable");
        List<Entry> unread = new ArrayList<>();
        visitLiveEntries(chatId, entry -> {
            if (!entry.outgoing() && !entry.state().equals("READ") && entry.expiry() != ChatEnvelope.Expiry.VIEW_ONCE) unread.add(entry);
        });
        vault.transaction(() -> {
            markRead(unread);
            vault.remove("unread-mark/" + chatId);
            return null;
        });
    }

    void forget(Peer peer) throws Exception {
        PhotoSharingService.endFor(account.userId(), peer.userId());
        for (Entry entry : entries(peer.userId())) erase(entry, "delete");
        vault.transaction(() -> {
            photos.forget(peer);
            signal.forgetPeer(peer.userId());
            vault.remove("contact/" + peer.userId());
            vault.remove(NEARBY + peer.userId());
            vault.remove(RANDOM + peer.userId());
            vault.remove("contact-name/" + peer.userId());
            vault.remove("muted/" + peer.userId());
            vault.remove("pinned/" + peer.userId());
            vault.remove("unread-mark/" + peer.userId());
            onboarding.dismiss(peer.userId());
            return null;
        });
    }

    void discardBlockedContact(UUID peerId) throws Exception {
        if (account == null || !safety.isBlocked(peerId)) throw new SecurityException("A blocked account is required");
        PhotoSharingService.endFor(account.userId(), peerId);
        presence.disconnected();
        for (String name : vault.names("entry/")) {
            Entry entry = read(name, Entry.class);
            if (entry == null) continue;
            if (entry.groupEpoch() == null && peerId.equals(entry.peerId())
                    || entry.groupEpoch() != null && !entry.outgoing() && peerId.equals(entry.senderId()))
                erase(entry, entry.outgoing() ? null : "delete");
        }
        Peer saved = read("contact/" + peerId, Peer.class);
        vault.transaction(() -> {
            for (String name : vault.names("outbox/"))
                if (peerId.equals(read(name, Outbox.class).message().recipientId())) vault.remove(name);
            if (saved != null) photos.forget(saved);
            else {
                for (String prefix : List.of("profile-photo-cache/", "profile-photo-request/", "profile-photo-grant/"))
                    vault.remove(prefix + peerId);
                for (String name : vault.names("profile-photo-out/"))
                    if (peerId.equals(read(name, ProfilePhotos.Queued.class).packet().recipientId())) vault.remove(name);
            }
            vault.remove("contact/" + peerId);
            vault.remove(NEARBY + peerId);
            vault.remove(RANDOM + peerId);
            vault.remove("contact-name/" + peerId);
            vault.remove("muted/" + peerId);
            vault.remove("pinned/" + peerId);
            vault.remove("unread-mark/" + peerId);
            onboarding.dismiss(peerId);
            groups.discardBlockedControls(peerId);
            return null;
        });
        // Shared-group controls still need the pinned Signal ratchet, never direct-contact permission.
    }

    private void replenishKeys() throws Exception {
        signal.prunePreKeys(Instant.now().minusSeconds(172800));
        KeyCount count = api.call("GET", "/keys", null, KeyCount.class);
        if (count == null || count.remaining() < 0 || count.remaining() > 256)
            throw new SecurityException("Invalid public key inventory");
        if (count.fallbackSupported()) replenishFallback(count);
        byte[] pending = vault.get("public-upload");
        if (pending == null) {
            int target = groups.conversations().isEmpty() ? 16 : 224;
            if (count.remaining() >= target) return;
            int uploadCount = Math.min(32,target-count.remaining());
            pending = vault.transaction(() -> {
                signal.prunePreKeys(Instant.now().minusSeconds(172800));
                List<PublicBundle> keys = new ArrayList<>();
                for (int index = 0; index < uploadCount; index++) keys.add(signal.generatePreKey(Instant.now()));
                byte[] upload = bytes(Collections.singletonMap("keys", keys));
                vault.put("public-upload", upload);
                return upload;
            });
        }
        api.call("POST", "/keys", JSON.fromJson(new String(pending, StandardCharsets.UTF_8), com.google.gson.JsonObject.class), Void.class);
        vault.transaction(() -> { vault.remove("public-upload"); return null; });
    }

    private void replenishFallback(KeyCount count) throws Exception {
        long now = System.currentTimeMillis();
        FallbackKey saved = read("fallback-key", FallbackKey.class);
        if (saved == null || saved.expiresAt() - now <= 23L * 86400_000) {
            Instant expiresAt = Instant.ofEpochMilli(now + 30L * 86400_000 - 300_000);
            saved = vault.transaction(() -> {
                FallbackKey generated = new FallbackKey(signal.generateFallbackPreKey(Instant.ofEpochMilli(now), expiresAt), expiresAt.toEpochMilli());
                write("fallback-key", generated);
                return generated;
            });
        }
        if (count.fallbackKeyId() != saved.key().kyberPreKeyId() || count.fallbackExpiresAt() != saved.expiresAt())
            api.call("PUT", "/keys/fallback", saved, Void.class);
    }

    PublicBundle claimPreKey(UUID peerId) throws Exception {
        return api.call("POST", "/keys/" + peerId + "/claim?fallback=true", null, PublicBundle.class);
    }

    void send(Peer peer, String text, byte[] image, ChatEnvelope.Expiry expiry) throws Exception {
        send(peer, text, image, expiry, null, UUID.randomUUID(), System.currentTimeMillis(), () -> { });
    }

    void send(Peer peer, String text, byte[] image, ChatEnvelope.Expiry expiry, UUID id, long createdAt, Runnable stored) throws Exception {
        send(peer, text, image, expiry, null, id, createdAt, stored);
    }

    void send(Peer peer, String text, byte[] image, ChatEnvelope.Expiry expiry, ChatEnvelope.Reference reference, UUID id, long createdAt, Runnable stored) throws Exception {
        send(peer, text, image, expiry, reference, null, id, createdAt, stored);
    }

    /** {@code album} says that this photo is one of several sent together: never for text, and never for a view-once photo. */
    void send(Peer peer, String text, byte[] image, ChatEnvelope.Expiry expiry, ChatEnvelope.Reference reference, ChatEnvelope.Album album,
              UUID id, long createdAt, Runnable stored) throws Exception {
        if (album != null && (image == null || expiry == ChatEnvelope.Expiry.VIEW_ONCE || !album.valid())) throw new IllegalArgumentException("Invalid album");
        safety.requireAllowed(peer.userId());
        safety.refresh();
        safety.requireAllowed(peer.userId());
        long expiresAt = Math.addExact(createdAt, expiry.milliseconds);
        if (expiresAt <= System.currentTimeMillis()) throw new IllegalArgumentException("Message expired");
        purge();
        onboarding.prepare(peer);
        try {
            Contact current = api.call("GET", "/users/id/" + peer.userId(), null, Contact.class);
            onboarding.requireCurrent(peer.userId(), current);
            if (!current.deviceId().equals(peer.deviceId()) || !current.identityKey().equals(peer.identityKey()))
                throw new SecurityException("Peer device changed; independent verification is required");
        } catch (IOException failure) {
            online = false;
            if (failure instanceof RelayApi.ApiFailure apiFailure && apiFailure.status < 500) throw failure;
            if (!signal.hasSession(peer.userId())) throw failure;
        }
        if (!signal.hasSession(peer.userId())) {
            PublicBundle bundle = claimPreKey(peer.userId());
            signal.establish(peer.userId(), bundle, Instant.now());
        }
        Instant now = Instant.now();
        UUID mediaId = image == null ? null : UUID.randomUUID();
        ImageCipher.EncryptedImage encryptedImage = image == null ? null : ImageCipher.encrypt(mediaId, image);
        int[] size = image == null ? null : SafeImages.bounds(image);
        ChatEnvelope.Attachment attachment = encryptedImage == null ? null : new ChatEnvelope.Attachment(mediaId, encryptedImage.key(), encryptedImage.nonce(),
            "image/jpeg", size == null ? 0 : size[0], size == null ? 0 : size[1], album);
        ChatEnvelope envelope = new ChatEnvelope(1, id, account.userId(), account.deviceId(), peer.userId(), peer.deviceId(),
            createdAt, expiresAt, expiry.wire(), image == null ? text : null, attachment, null, reference, null);
        envelope.verify(id, account.userId(), account.deviceId(), peer.userId(), peer.deviceId(), expiry.wire(), expiresAt, mediaId, now);
        Entry entry = new Entry(id, peer.userId(), expiresAt, expiry, true, image != null, "PENDING", account.userId()).withPhoto(PhotoInfo.of(attachment, reference));
        try {
            // Only once the send is certain to be stored, so a send that fails earlier never costs anyone an old message.
            if (!makeRoom(image == null ? 0 : image.length * 2L)) throw new CapacityReached();
            vault.transaction(() -> {
                safety.requireAllowed(peer.userId());
                SignalClient.Packet encrypted = signal.encrypt(peer.userId(), bytes(envelope), now);
                Send request = new Send(id, peer.userId(), peer.deviceId(), expiry.wire(), expiresAt, encrypted.type(), encrypted.ciphertext(), mediaId);
                write("outbox/" + id, new Outbox(request, encryptedImage == null ? null : encryptedImage.ciphertext()));
                write("entry/" + id, entry);
                storeContent(entry, new Content(envelope, image));
                return null;
            });
        } catch (Exception failure) { AndroidVault.deleteContentKey(expiresAt, id, account.userId()); throw failure; }
        finally { if (encryptedImage != null) Arrays.fill(encryptedImage.key(), (byte) 0); }
        stored.run();
        try { flushOutgoing(); }
        catch (IOException failure) {
            online = false;
            if (failure instanceof RelayApi.ApiFailure apiFailure && apiFailure.status == 401) invalidateToken();
        }
    }

    /** Built and verified, but not yet queued: every control message (a reaction, an edit or a delete-for-everyone) shares this. */
    private Send buildControl(UUID peerId, String kind, ChatEnvelope.Action action, Instant now) throws Exception {
        Peer peer = peer(peerId);
        if (peer == null) throw new SecurityException("Unknown contact");
        safety.requireAllowed(peerId);
        onboarding.prepare(peer);
        if (!signal.hasSession(peerId)) { PublicBundle bundle = claimPreKey(peerId); signal.establish(peerId, bundle, now); }
        UUID id = UUID.randomUUID();
        long expiresAt = now.toEpochMilli() + ChatEnvelope.Expiry.HOUR_1.milliseconds;
        ChatEnvelope envelope = new ChatEnvelope(1, id, account.userId(), account.deviceId(), peer.userId(), peer.deviceId(),
                now.toEpochMilli(), expiresAt, ChatEnvelope.Expiry.HOUR_1, null, null, kind, null, action);
        envelope.verify(id, account.userId(), account.deviceId(), peer.userId(), peer.deviceId(), ChatEnvelope.Expiry.HOUR_1, expiresAt, null, now);
        SignalClient.Packet encrypted = signal.encrypt(peer.userId(), bytes(envelope), now);
        return new Send(id, peer.userId(), peer.deviceId(), ChatEnvelope.Expiry.HOUR_1, expiresAt, encrypted.type(), encrypted.ciphertext(), null);
    }

    /** {@code emoji} null removes this phone's own reaction; otherwise it must be one of {@link ChatEnvelope#REACTIONS}. Either party's
     * message, in a 1:1 conversation only (a group reaction is not part of this). */
    void react(Entry entry, String emoji) throws Exception {
        react(entry, emoji, stored -> { });
    }

    void react(Entry entry, String emoji, java.util.function.Consumer<Entry> stored) throws Exception {
        if (entry.groupEpoch() != null) throw new IllegalArgumentException("React to a group message through the group, not this method");
        if (emoji != null && !ChatEnvelope.REACTIONS.contains(emoji)) throw new IllegalArgumentException("Not an offered reaction");
        reactionTarget(entry);
        safety.refresh();
        Instant now = Instant.now();
        Send control = buildControl(entry.peerId(), ChatEnvelope.REACTION, new ChatEnvelope.Action(entry.id(), emoji, null), now);
        Entry updated = vault.transaction(() -> {
            Entry current = reactionTarget(entry).withReaction(true, emoji);
            write("entry/" + entry.id(), current);
            write("outbox/" + control.id(), new Outbox(control, null));
            return current;
        });
        stored.accept(updated);
        try { flushOutgoing(); }
        catch (IOException failure) { online = false; if (failure instanceof RelayApi.ApiFailure apiFailure && apiFailure.status == 401) invalidateToken(); }
    }

    private Entry reactionTarget(Entry target) throws Exception {
        safety.requireAllowed(target.peerId());
        Entry current = read("entry/" + target.id(), Entry.class);
        if (current == null || !current.peerId().equals(target.peerId()) || current.groupEpoch() != null
                || current.expiresAt() <= System.currentTimeMillis()) throw new IllegalArgumentException("Message is no longer available");
        return current;
    }

    /** Only a text message this phone sent, still alive, can be edited; the lifetime does not reset. 1:1 only. */
    void editMessage(Entry entry, String newText) throws Exception {
        if (entry.groupEpoch() != null) throw new IllegalArgumentException("Edit a group message through the group, not this method");
        if (!entry.outgoing()) throw new SecurityException("Only the sender can edit a message");
        if (entry.image() || entry.expiry() == ChatEnvelope.Expiry.VIEW_ONCE) throw new IllegalArgumentException("Only a sent text message can be edited");
        if (entry.expiresAt() <= System.currentTimeMillis()) throw new IllegalArgumentException("Message expired");
        String trimmed = newText == null ? "" : newText.trim();
        if (trimmed.isEmpty() || trimmed.getBytes(StandardCharsets.UTF_8).length > 16_384) throw new IllegalArgumentException("Invalid message text");
        safety.refresh();
        Instant now = Instant.now();
        Send control = buildControl(entry.peerId(), ChatEnvelope.EDIT, new ChatEnvelope.Action(entry.id(), null, trimmed), now);
        vault.transaction(() -> {
            safety.requireNotDeleting();
            byte[] plaintext = vault.unseal(contentKey(entry), vault.get("body/" + entry.id()));
            Content previous;
            try { previous = JSON.fromJson(new String(plaintext, StandardCharsets.UTF_8), Content.class); }
            finally { Arrays.fill(plaintext, (byte) 0); }
            ChatEnvelope original = previous.envelope();
            ChatEnvelope updated = new ChatEnvelope(original.version(), original.id(), original.senderId(), original.senderDeviceId(),
                    original.recipientId(), original.recipientDeviceId(), original.sentAt(), original.expiresAt(), original.expiry(),
                    trimmed, null, null, original.reference(), null);
            updated.verify(original.id(), original.senderId(), original.senderDeviceId(), original.recipientId(), original.recipientDeviceId(),
                    original.expiry(), original.expiresAt(), null, Instant.now());
            storeContent(entry, new Content(updated, null));
            write("entry/" + entry.id(), entry.withEdited());
            write("outbox/" + control.id(), new Outbox(control, null));
            return null;
        });
        try { flushOutgoing(); }
        catch (IOException failure) { online = false; if (failure instanceof RelayApi.ApiFailure apiFailure && apiFailure.status == 401) invalidateToken(); }
    }

    /** Only a message this phone sent, still alive, can be withdrawn for both sides; unlike the other party's own local "Delete",
     * this removes it on both phones, at once, with no trace left behind (not a placeholder). 1:1 only. */
    void deleteForEveryone(Entry entry) throws Exception {
        if (entry.groupEpoch() != null) throw new IllegalArgumentException("Delete a group message through the group, not this method");
        if (!entry.outgoing()) throw new SecurityException("Only the sender can delete a message for everyone");
        if (entry.expiresAt() <= System.currentTimeMillis()) throw new IllegalArgumentException("Message expired");
        safety.refresh();
        Instant now = Instant.now();
        Send control = buildControl(entry.peerId(), ChatEnvelope.DELETE, new ChatEnvelope.Action(entry.id(), null, null), now);
        vault.transaction(() -> {
            erase(entry, "delete");
            write("outbox/" + control.id(), new Outbox(control, null));
            return null;
        });
        try { flushOutgoing(); }
        catch (IOException failure) { online = false; if (failure instanceof RelayApi.ApiFailure apiFailure && apiFailure.status == 401) invalidateToken(); }
    }

    void storeContent(Entry entry, Content content) throws Exception {
        safety.requireNotDeleting();
        byte[] plaintext = bytes(content);
        try {
            byte[] sealed = vault.seal(contentKey(entry), plaintext);
            vault.put("body/" + entry.id(), sealed);
            rememberWords(entry, sealed, content);
        } finally { Arrays.fill(plaintext, (byte) 0); }
    }

    // What this phone has just written or received is in hand: its words go into memory with the record they were sealed into, so the chat
    // that shows it does not ask the Keystore for them again. A photo and a view-once message are never kept.
    private void rememberWords(Entry entry, byte[] sealed, Content content) {
        if (entry.image() || entry.expiry() == ChatEnvelope.Expiry.VIEW_ONCE || content == null || content.envelope() == null) return;
        readWords.put(entry.id(), sealed, entry.expiresAt(),
                new MessageWords.Words(content.envelope().text(), content.envelope().reference()), System.currentTimeMillis());
    }

    private String contentKey(Entry entry) {
        if (account == null || (entry.keyOwner() != null && !entry.keyOwner().equals(account.userId())))
            throw new SecurityException("Content belongs to another account");
        return AndroidVault.contentAlias(entry.expiresAt(), entry.id(), entry.keyOwner());
    }

    List<Entry> entries(UUID peerId) {
        List<Entry> result = new ArrayList<>();
        visitLiveEntries(peerId, result::add);
        result.sort(Comparator.comparingLong(entry -> entry.expiresAt() - entry.expiry().milliseconds));
        return result;
    }

    private void visitLiveEntries(UUID peerId, Consumer<Entry> visit) {
        Map<UUID, Boolean> blocked = new HashMap<>();
        long now = System.currentTimeMillis();
        List<String> names = vault.names("entry/");
        for (String name : names) {
            Entry entry = readEntry(name);
            if (entry == null || entry.expiresAt() <= now || (peerId != null && !peerId.equals(entry.peerId()))) continue;
            if (!blocked.computeIfAbsent(entry.groupEpoch() == null ? entry.peerId() : entry.senderId(), safety::isBlocked)) visit.accept(entry);
        }
        forgetParsedEntries(names);
    }

    /** One stored message record, or null; far cheaper than listing a whole conversation to find a single message. */
    Entry entry(UUID id) { return readEntry("entry/" + id); }

    /** True while the message record exists; a screen refresh uses it to tell a vanished message from a real failure. */
    boolean hasEntry(UUID id) { return vault.get("entry/" + id) != null; }

    /** Unread incoming messages per conversation, counted in one pass instead of one scan per row. */
    Map<UUID, Long> unreadCounts() {
        Map<UUID, Long> counts = new HashMap<>();
        visitLiveEntries(null, entry -> {
            if (!entry.outgoing() && !entry.state().equals("READ")) counts.merge(entry.peerId(), 1L, Long::sum);
        });
        return counts;
    }

    Content content(Entry entry, boolean consume) throws Exception { return content(entry, consume, true); }

    /**
     * What the list of a chat draws for a text message: its words and what it quotes. The words of a message that was read lately, or that
     * this phone has just written or received, come from memory (see {@link MessageWords}); the rest are decrypted as {@link #content} does,
     * with the same checks, and then kept. Nothing is marked read here, and a view-once message is never read through this, nor kept.
     */
    MessageWords.Words words(Entry entry) throws Exception {
        safety.requireAllowed(entry.groupEpoch() == null ? entry.peerId() : entry.senderId());
        long now = System.currentTimeMillis();
        if (entry.expiresAt() <= now) { erase(entry, null); throw new SecurityException("Message expired"); }
        if (entry.expiry() == ChatEnvelope.Expiry.VIEW_ONCE) throw new SecurityException("Explicit viewing is required");
        String key = contentKey(entry);
        long ticket = readWords.ticket();
        byte[] sealed = vault.get("body/" + entry.id());
        MessageWords.Words held = sealed == null ? null : readWords.get(entry.id(), sealed, now);
        if (held != null) return held;
        byte[] plaintext = vault.unseal(key, sealed);
        try {
            Content content = JSON.fromJson(new String(plaintext, StandardCharsets.UTF_8), Content.class);
            MessageWords.Words words = new MessageWords.Words(content.envelope().text(), content.envelope().reference());
            if (!entry.image()) {
                Runnable hook = beforeWordsAreKept;
                if (hook != null) hook.run();
                // Refused when the message, or anything else, was removed while this was being decrypted (see MessageWords.ticket).
                readWords.put(entry.id(), sealed, entry.expiresAt(), words, now, ticket);
            }
            return words;
        } finally { Arrays.fill(plaintext, (byte) 0); }
    }

    /** For tests: run between decrypting the words of a message and keeping them, standing for what another thread may do just then. */
    volatile Runnable beforeWordsAreKept;

    /** Drops the words of every message whose deadline has come; the screen calls it as it removes the rows of expired messages. */
    void dropExpiredWords() { readWords.dropExpired(System.currentTimeMillis()); }

    /**
     * Reads the words of the newest text messages of a chat into memory, so that the chat opens without waiting for the Keystore for them.
     * Nothing is marked read and nothing is shown. It stops at once when {@code stop} says so, and at the first message that cannot be
     * read, which is no failure: this is only done ahead of time. Returns how many messages it had to ask the Keystore about.
     */
    int readAhead(UUID peerId, int newest, BooleanSupplier stop) {
        List<Entry> all = entries(peerId);
        int asked = 0, taken = 0;
        for (int index = all.size() - 1; index >= 0 && taken < newest; index--) {
            Entry entry = all.get(index);
            if (entry.image() || entry.expiry() == ChatEnvelope.Expiry.VIEW_ONCE) continue;
            if (stop.getAsBoolean()) break;
            taken++;
            boolean inMemory = readWords.holds(entry.id());
            try { words(entry); }
            catch (Exception unavailable) { break; }
            if (!inMemory) asked++;
        }
        return asked;
    }

    /**
     * The chats that are likeliest to be opened next, likeliest first: those with unread messages, then the most recently active ones;
     * a muted chat only after all the others. A contact whose new identity is waiting for review is left out: nothing from it is read until
     * the person has looked at it.
     */
    List<UUID> likelyNext(int count) {
        Map<UUID, long[]> chats = new HashMap<>();
        visitLiveEntries(null, entry -> {
            long[] chat = chats.computeIfAbsent(entry.peerId(), id -> new long[2]);
            if (!entry.outgoing() && !entry.state().equals("READ")) chat[0]++;
            chat[1] = Math.max(chat[1], entry.expiresAt() - entry.expiry().milliseconds);
        });
        Set<UUID> muted = mutedChats();
        List<UUID> order = new ArrayList<>(chats.keySet());
        order.removeAll(onboarding.changedContacts());
        order.sort(Comparator.<UUID>comparingInt(id -> muted.contains(id) ? 1 : 0)
                .thenComparingInt(id -> chats.get(id)[0] > 0 ? 0 : 1)
                .thenComparing((first, second) -> Long.compare(chats.get(second)[1], chats.get(first)[1])));
        return new ArrayList<>(order.subList(0, Math.min(count, order.size())));
    }

    /** With markRead false the caller records receipts for a whole screen at once through markRead(Collection). */
    Content content(Entry entry, boolean consume, boolean markRead) throws Exception {
        safety.requireAllowed(entry.groupEpoch() == null ? entry.peerId() : entry.senderId());
        if (entry.expiresAt() <= System.currentTimeMillis()) { erase(entry, null); throw new SecurityException("Message expired"); }
        if (entry.expiry() == ChatEnvelope.Expiry.VIEW_ONCE && !consume) throw new SecurityException("Explicit viewing is required");
        byte[] plaintext = vault.unseal(contentKey(entry), vault.get("body/" + entry.id()));
        try {
            Content content = JSON.fromJson(new String(plaintext, StandardCharsets.UTF_8), Content.class);
            if (entry.expiry() == ChatEnvelope.Expiry.VIEW_ONCE) erase(entry, entry.outgoing() ? null : "read");
            else if (markRead && !entry.outgoing() && !entry.state().equals("READ")) markRead(List.of(entry));
            return content;
        } finally { Arrays.fill(plaintext, (byte) 0); }
    }

    /** Records read receipts in one durable commit; entries that vanished or were already read in the meantime are skipped. */
    void markRead(Collection<Entry> entries) throws Exception {
        if (entries.isEmpty()) return;
        vault.transaction(() -> {
            for (Entry entry : entries) {
                Entry stored = read("entry/" + entry.id(), Entry.class);
                if (stored == null || stored.outgoing() || stored.state().equals("READ")) continue;
                write("entry/" + stored.id(), stored.withState("READ"));
                if (stored.groupEpoch() != null) groups.acknowledge(stored, "read");
                else write("ack/" + stored.id(), new Ack(stored.id(), stored.expiresAt(), "read"));
            }
            return null;
        });
    }

    void erase(Entry entry, String acknowledgement) throws Exception {
        contentKey(entry);
        vault.deleteOwnedContentKey(entry, account.userId());
        // Its words leave memory once the key has gone, not before: a read of them that was already under way can still finish after the
        // key is deleted, and the removal makes it put nothing (see MessageWords.ticket). From here nothing can decrypt them either.
        readWords.remove(entry.id());
        vault.transaction(() -> {
            vault.remove("body/" + entry.id());
            vault.remove("entry/" + entry.id());
            parsedEntries.remove("entry/" + entry.id());
            vault.remove("outbox/" + entry.id());
            vault.remove("group-out/" + entry.id());
            if (acknowledgement != null && entry.expiresAt() > System.currentTimeMillis()) {
                if (entry.groupEpoch()!=null) groups.acknowledge(entry,acknowledgement);
                else write("ack/" + entry.id(), new Ack(entry.id(), entry.expiresAt(), acknowledgement));
            }
            return null;
        });
    }

    /**
     * Makes room for one more message so a chat never stops for want of space. When the phone holds the most live messages, or its
     * encrypted store passes a soft size (photos are what make it large), this removes the messages that would expire soonest, which
     * loses the least of their lifetime: a batch when the count is the problem, the earliest photos until some megabytes are free
     * when size is. Only messages already seen, or sent by this phone and no longer waiting to be sent, are ever removed; an unread
     * message is never taken. The records go in one commit and the keys right after it, and the sender is told nothing.
     * Returns false only when there is nothing that may be removed, so the old behavior (refuse to send, leave incoming messages at
     * the relay) is the last resort rather than the usual one.
     */
    boolean makeRoom(long incomingBytes) throws Exception {
        List<String> names = vault.names("entry/");
        long used = vault.sizeBytes();
        boolean tooMany = names.size() >= liveLimit, tooBig = used + incomingBytes > SOFT_STORE_BYTES;
        if (!tooMany && !tooBig) return true;
        Set<String> unsent = new HashSet<>();
        for (String name : vault.names("outbox/")) unsent.add(name.substring("outbox/".length()));
        for (String name : vault.names("group-out/")) unsent.add(name.substring("group-out/".length()));
        List<Entry> removable = new ArrayList<>();
        for (String name : names) {
            Entry entry = readEntry(name);
            if (entry != null && !unsent.contains(entry.id().toString()) && (entry.outgoing() || entry.state().equals("READ"))) removable.add(entry);
        }
        removable.sort(Comparator.comparingLong(Entry::expiresAt).thenComparingLong(entry -> entry.expiresAt() - entry.expiry().milliseconds));
        Set<UUID> chosenIds = new HashSet<>();
        List<Entry> chosen = new ArrayList<>();
        long freed = 0;
        if (tooMany) {
            int batch = Math.max(1, liveLimit / 20);
            int wanted = names.size() - (liveLimit - batch);
            for (Entry entry : removable) {
                if (chosen.size() >= wanted) break;
                chosen.add(entry); chosenIds.add(entry.id());
                if (entry.image()) freed += vault.length("body/" + entry.id());
            }
        }
        if (tooBig) {
            for (Entry entry : removable) {
                if (used - freed + incomingBytes <= SOFT_STORE_BYTES - FREED_STORE_BYTES) break;
                if (!entry.image() || !chosenIds.add(entry.id())) continue;
                chosen.add(entry); freed += vault.length("body/" + entry.id());
            }
        }
        int removed = chosen.isEmpty() ? 0 : evict(chosen);
        return names.size() - removed < liveLimit && used - freed + incomingBytes <= SAFE_STORE_BYTES;
    }

    // All the records go in one encrypted commit, so removing a batch costs one write, not one per message, and the keys are deleted
    // only once that commit is durable (afterCommit also covers a call made inside an outer transaction that later rolls back). The
    // other order would leave messages that are still listed but whose keys are gone when a commit fails, and a screen opening such a
    // message could only report a failure; this way a message whose key is gone has already been removed, and a failure between the
    // two steps leaves a key with nothing left to open, which expires with its message like any other.
    // A received message's "seen" marker has to outlast the relay's copy of it, no longer. Once the receipt for it has been accepted
    // the relay takes it out of the recipient's inbox, so the marker goes with the message and a busy phone cannot fill the store with
    // markers of messages it has already removed. While a receipt is still waiting, or was refused and held (see HELD), it stays.
    private int evict(List<Entry> victims) throws Exception {
        List<Entry> removed = new ArrayList<>();
        for (Entry entry : victims) {
            try { contentKey(entry); }
            catch (SecurityException foreign) { continue; }
            removed.add(entry);
        }
        Exception[] failure = new Exception[1];
        vault.transaction(() -> {
            for (Entry entry : removed) {
                vault.remove("body/" + entry.id());
                vault.remove("entry/" + entry.id());
                parsedEntries.remove("entry/" + entry.id());
                vault.remove("outbox/" + entry.id());
                vault.remove("group-out/" + entry.id());
                if (!entry.outgoing() && vault.get("ack/" + entry.id()) == null && vault.get("group-ack/" + entry.id()) == null)
                    vault.remove("seen/" + entry.id());
            }
            vault.afterCommit(() -> {
                for (Entry entry : removed) {
                    try { vault.deleteOwnedContentKey(entry, account.userId()); }
                    catch (Exception error) { if (failure[0] == null) failure[0] = error; else failure[0].addSuppressed(error); }
                    // Once the key has gone, and not before: a read of its words that was already under way must put nothing.
                    finally { readWords.remove(entry.id()); }
                }
            });
            return null;
        });
        if (failure[0] != null) throw failure[0];
        return removed.size();
    }

    void purge() throws Exception {
        safety.requireNotDeleting();
        long now = System.currentTimeMillis();
        AndroidVault.expireContentKeys(now);
        readWords.dropExpired(now);
        vault.transaction(() -> {
            for (String prefix : accountPrefixes()) {
                groups.purge(prefix,now);
                photos.purge(prefix,now);
                Renewal pending = read(prefix + "session-renewal", Renewal.class);
                if (pending != null && pending.expiresAt() <= now) vault.remove(prefix + "session-renewal");
                for (String name : vault.names(prefix + "entry/")) {
                    Entry entry = readEntry(name);
                    if (entry.expiresAt() <= now) {
                        vault.remove(name);
                        parsedEntries.remove(name);
                        vault.remove(prefix + "body/" + entry.id());
                        vault.remove(prefix + "outbox/" + entry.id());
                    }
                }
                for (String name : vault.names(prefix + "outbox/")) if (read(name, Outbox.class).message().expiresAt() <= now) vault.remove(name);
                for (String name : vault.names(prefix + "ack/")) if (read(name, Ack.class).expiresAt() <= now) vault.remove(name);
                for (String name : vault.names(prefix + "seen/")) {
                    long deadline = Long.parseLong(new String(vault.get(name), StandardCharsets.US_ASCII));
                    if (deadline <= now) vault.remove(name);
                }
            }
            return null;
        });
    }

    private List<String> accountPrefixes() {
        List<String> prefixes = new ArrayList<>();
        prefixes.add("");
        for (String name : vault.names(AndroidVault.SAVED_ACCOUNT)) {
            if (!name.endsWith("/account")) continue;
            Account saved = read(name, Account.class);
            String prefix = AndroidVault.savedAccountPrefix(saved.userId());
            if (!name.equals(prefix + "account")) throw new SecurityException("Invalid saved account partition");
            prefixes.add(prefix);
        }
        return prefixes;
    }

    private void flushOutgoing() throws Exception { flushOutgoing(() -> false); }

    private boolean flushOutgoing(BooleanSupplier yield) throws Exception {
        safety.requireNotDeleting();
        List<String> pending = vault.names("outbox/");
        if (!pending.isEmpty()) safety.refresh();
        for (String name : pending) {
            if (yield.getAsBoolean()) return false;
            Outbox outbox = read(name, Outbox.class);
            if (outbox == null) continue;
            Send message = outbox.message();
            if (safety.isBlocked(message.recipientId())) { discardBlockedContact(message.recipientId()); continue; }
            if (message.expiresAt() <= System.currentTimeMillis()) continue;
            if (onboarding.retiredDevice(message.recipientId(), message.recipientDeviceId())) {
                // Queued while an identity was pinned that is retired now: it was encrypted for a device the app no longer trusts, so it is not sent.
                vault.transaction(() -> {
                    Entry entry = read("entry/" + message.id(), Entry.class);
                    if (entry != null) write("entry/" + entry.id(), entry.withState("Not sent: contact unavailable"));
                    vault.remove(name);
                    return null;
                });
                continue;
            }
            Status status;
            try {
                if (message.mediaId() != null) api.upload(message.mediaId(), message.recipientId(), message.recipientDeviceId(), message.expiresAt(), outbox.media());
                status = api.call("POST", "/messages", message, Status.class);
            } catch (RelayApi.ApiFailure failure) {
                if (failure.status != 403 && failure.status != 404) throw failure;
                vault.transaction(() -> {
                    Entry entry = read("entry/" + message.id(), Entry.class);
                    if (entry != null) write("entry/" + entry.id(), entry.withState("Not sent: contact unavailable"));
                    vault.remove(name);
                    return null;
                });
                continue;
            }
            if (safety.isBlocked(message.recipientId())) { discardBlockedContact(message.recipientId()); continue; }
            Entry previous = read("entry/" + message.id(), Entry.class);
            if (previous == null) { vault.transaction(() -> { vault.remove(name); return null; }); continue; }
            vault.transaction(() -> {
                write("entry/" + message.id(), previous.withState(status.state()));
                vault.remove(name);
                return null;
            });
            if (message.expiry() == ChatEnvelope.Expiry.VIEW_ONCE) {
                AndroidVault.deleteContentKey(message.expiresAt(), message.id(), previous.keyOwner());
                vault.transaction(() -> { vault.remove("body/" + message.id()); return null; });
            }
        }
        return true;
    }

    private void flushAcks() throws Exception { flushAcks(() -> false); }

    private boolean flushAcks(BooleanSupplier yield) throws Exception {
        // Everything the relay accepted is removed in one encrypted commit at the end, not one commit per receipt; an acknowledgement
        // whose removal is lost to a crash is simply sent again, and the relay already treats a repeat as done.
        Map<String, Ack> sent = new LinkedHashMap<>(), refused = new LinkedHashMap<>();
        Exception failure = null;
        boolean finished = true;
        try {
            for (String name : vault.names("ack/")) {
                if (yield.getAsBoolean()) { finished = false; break; }
                Ack acknowledgement = read(name, Ack.class);
                if (acknowledgement == null || acknowledgement.action().equals(HELD)) continue;
                boolean delete = acknowledgement.action().equals("delete");
                try {
                    api.call(delete ? "DELETE" : "POST", "/messages/" + acknowledgement.id()
                            + (delete ? "" : "/" + acknowledgement.action()), null, Void.class);
                    sent.put(name, acknowledgement);
                } catch (RelayApi.ApiFailure rejected) {
                    if (rejected.status != 404 && rejected.status != 410 && !(rejected.status == 403 && delete)) throw rejected;
                    // Refused is not the same as done: a block makes the relay answer "not found" and hand the message over again later.
                    (delete ? sent : refused).put(name, acknowledgement);
                }
            }
        } catch (Exception error) { failure = error; }
        if (!sent.isEmpty() || !refused.isEmpty()) {
            try {
                vault.transaction(() -> {
                    // A read receipt stored while "delivered" was in flight replaces it under the same name; keep it for the next pass.
                    for (Map.Entry<String, Ack> done : sent.entrySet())
                        if (done.getValue().equals(read(done.getKey(), Ack.class))) vault.remove(done.getKey());
                    for (Map.Entry<String, Ack> held : refused.entrySet())
                        if (held.getValue().equals(read(held.getKey(), Ack.class)))
                            write(held.getKey(), new Ack(held.getValue().id(), held.getValue().expiresAt(), HELD));
                    return null;
                });
            } catch (Exception error) {
                if (failure == null) failure = error; else failure.addSuppressed(error);
            }
        }
        if (failure != null) throw failure;
        return finished;
    }

    /** A message that is not read (from a blocked sender, or from a retired device): its routing is checked, the relay is asked to delete it, and it is marked seen. */
    private void discard(Incoming message) throws Exception {
        if (message.id() == null || !account.userId().equals(message.recipientId())
                || !account.deviceId().equals(message.recipientDeviceId())
                || message.expiresAt() > System.currentTimeMillis() + 86_400_000L)
            throw new SecurityException("Invalid blocked message routing");
        vault.transaction(() -> {
            byte[] seen = vault.get("seen/" + message.id());
            long deadline = seen == null ? message.expiresAt()
                    : Math.min(message.expiresAt(), Long.parseLong(new String(seen, StandardCharsets.US_ASCII)));
            write("ack/" + message.id(), new Ack(message.id(), deadline, "delete"));
            vault.put("seen/" + message.id(), Long.toString(deadline).getBytes(StandardCharsets.US_ASCII));
            return null;
        });
    }

    /**
     * Starts fetching the pictures of the messages that {@link #receive} will certainly fetch, so that the network wait of one overlaps the
     * work on another. A message is left out unless it passes every check that receive makes before it fetches (and that can be made
     * without side effects), so nothing is fetched early for a sender that is blocked, retired, unknown or unverified, or for a message
     * that has been seen or has expired; those are fetched, if at all, by receive itself, as before.
     */
    private MediaPrefetch prefetchMedia(Incoming[] pending) {
        MediaPrefetch media = new MediaPrefetch();
        RelayApi relay = api;
        long now = System.currentTimeMillis();
        for (Incoming message : pending) {
            if (message.mediaId() == null || message.expiresAt() <= now || !fetchesItsPicture(message)) continue;
            media.expect(message.mediaId(), () -> relay.downloadBesideOthers(message.mediaId()));
        }
        media.start();
        return media;
    }

    private boolean fetchesItsPicture(Incoming message) {
        if (safety.isBlocked(message.senderId()) || onboarding.fromRetiredContact(message.senderId(), message.senderDeviceId())) return false;
        if (!signal.isVerified(message.senderId()) || onboarding.rotationPending(message.senderId())) return false;
        Peer sender = read("contact/" + message.senderId(), Peer.class);
        return sender != null && sender.deviceId().equals(message.senderDeviceId()) && vault.get("seen/" + message.id()) == null;
    }

    private void receive(Incoming message, MediaPrefetch media) throws Exception {
        if (message.expiresAt() <= System.currentTimeMillis()) return;
        if (safety.isBlocked(message.senderId())) { discard(message); return; }
        // From the device that was the official admin's until the pin moved: not read, and deleted at the relay, so that it neither stops every
        // sync that meets it nor is offered again. (A message from a device the app does not know is not this; see AdminOnboarding.)
        if (onboarding.fromRetiredContact(message.senderId(), message.senderDeviceId())) { discard(message); return; }
        // Left in random chat: whatever they still send is dropped. Strangers cannot send pictures.
        if (read("contact/" + message.senderId(), Peer.class) == null && leftRandom(message.senderId())
                || message.mediaId() != null && vault.get(RANDOM + message.senderId()) != null) { discard(message); return; }
        if (!signal.isVerified(message.senderId()) || read("contact/" + message.senderId(), Peer.class) == null
                || onboarding.rotationPending(message.senderId()))
            onboarding.acceptIncoming(message.senderId(), message.senderDeviceId());
        onboarding.requireSaved(message.senderId());
        Peer sender = read("contact/" + message.senderId(), Peer.class);
        if (!signal.isVerified(message.senderId()) || sender == null || !sender.deviceId().equals(message.senderDeviceId())) {
            // A saved contact writing from a device other than the saved one is usually a reinstall or a new phone: keep it for review.
            if (sender != null) onboarding.noteUnrecognizedSender(message.senderId(), message.senderDeviceId());
            unverifiedIncoming = true; return;
        }
        if (vault.get("seen/" + message.id()) != null) return;
        if (!makeRoom(0)) return;
        byte[] imageCiphertext = message.mediaId() == null ? null : media.take(message.mediaId(), () -> api.download(message.mediaId()));
        if (imageCiphertext != null && !makeRoom(imageCiphertext.length * 2L)) return;
        try {
            vault.transaction(() -> {
                safety.requireNotDeleting();
                byte[] plaintext = signal.decrypt(message.senderId(), new SignalClient.Packet(message.type(), message.ciphertext()));
                try {
                    ChatEnvelope envelope = JSON.fromJson(new String(plaintext, StandardCharsets.UTF_8), ChatEnvelope.class);
                    envelope.verify(message.id(), message.senderId(), message.senderDeviceId(), account.userId(), account.deviceId(),
                            message.expiry(), message.expiresAt(), message.mediaId(), Instant.now());
                    if (envelope.kind() != null) { receiveControl(message, envelope); return null; }
                    byte[] image = imageCiphertext == null ? null : ImageCipher.decrypt(message.mediaId(), imageCiphertext,
                            envelope.image().key(), envelope.image().nonce());
                    Entry entry = new Entry(message.id(), message.senderId(), message.expiresAt(),
                            ChatEnvelope.Expiry.received(message.expiry(), envelope.sentAt(), envelope.expiresAt()), false, image != null, "DELIVERED", account.userId())
                            .withPhoto(PhotoInfo.of(envelope.image(), envelope.reference()));
                    try { storeContent(entry, new Content(envelope, image)); }
                    finally { if (image != null) Arrays.fill(image, (byte) 0); }
                    write("entry/" + message.id(), entry);
                    write("ack/" + message.id(), new Ack(message.id(), message.expiresAt(), "delivered"));
                    vault.put("seen/" + message.id(), Long.toString(message.expiresAt()).getBytes(StandardCharsets.US_ASCII));
                } finally { Arrays.fill(plaintext, (byte) 0); }
                return null;
            });
        } catch (Exception failure) { AndroidVault.deleteContentKey(message.expiresAt(), message.id(), account.userId()); throw failure; }
    }

    /**
     * A reaction, an edit or a delete-for-everyone from the device that sent {@code target}: never a different conversation, and
     * never a device impersonating the one that actually sent the original (that binding is the Signal session's, not checked again
     * here). An edit or a delete can only apply to an entry this phone received from exactly that sender; a reaction can apply to
     * either side's own entry. The control itself is never shown as a message and never creates one.
     */
    private void receiveControl(Incoming message, ChatEnvelope envelope) throws Exception {
        Entry target = read("entry/" + envelope.action().targetId(), Entry.class);
        boolean owned = target != null && target.groupEpoch() == null && target.peerId().equals(message.senderId());
        if (owned) switch (envelope.kind()) {
            case ChatEnvelope.REACTION -> write("entry/" + target.id(), target.withReaction(false, envelope.action().emoji()));
            case ChatEnvelope.EDIT -> {
                if (!target.outgoing()) {
                    byte[] plaintext = vault.unseal(contentKey(target), vault.get("body/" + target.id()));
                    Content previous;
                    try { previous = JSON.fromJson(new String(plaintext, StandardCharsets.UTF_8), Content.class); }
                    finally { Arrays.fill(plaintext, (byte) 0); }
                    ChatEnvelope original = previous.envelope();
                    ChatEnvelope updated = new ChatEnvelope(original.version(), original.id(), original.senderId(), original.senderDeviceId(),
                            original.recipientId(), original.recipientDeviceId(), original.sentAt(), original.expiresAt(), original.expiry(),
                            envelope.action().text(), null, null, original.reference(), null);
                    storeContent(target, new Content(updated, null));
                    write("entry/" + target.id(), target.withEdited());
                }
            }
            case ChatEnvelope.DELETE -> { if (!target.outgoing()) erase(target, null); }
        }
        write("ack/" + message.id(), new Ack(message.id(), message.expiresAt(), "delivered"));
        vault.put("seen/" + message.id(), Long.toString(message.expiresAt()).getBytes(StandardCharsets.US_ASCII));
    }

    void sync() throws Exception { sync(() -> false); }

    boolean sync(BooleanSupplier yield) throws Exception { return sync(yield, peer -> { }); }

    /**
     * One sync pass. The caller can ask it to yield: it then stops between steps and returns false, which is
     * equivalent to a dropped connection at that point, and the next pass resumes from the stored state.
     * {@code received} names the conversation of an incoming message after it has been handled.
     */
    boolean sync(BooleanSupplier yield, Consumer<UUID> received) throws Exception {
        safety.requireNotDeleting();
        if (yield.getAsBoolean()) return false;
        purge();
        if (!authenticated()) {
            if (account != null && account.accessToken() != null && !account.accessToken().isEmpty()) invalidateToken();
            return true;
        }
        try {
            safety.refresh();
            if (yield.getAsBoolean()) return false;
            if (System.currentTimeMillis() >= nextKeyCheck) { replenishKeys(); nextKeyCheck = System.currentTimeMillis() + 30_000; }
            if (yield.getAsBoolean() || !flushAcks(yield)) return false;
            if (yield.getAsBoolean() || !flushOutgoing(yield)) return false;
            if (yield.getAsBoolean()) return false;
            unverifiedIncoming = false;
            Incoming[] pending = api.call("GET", "/messages/pending", null, Incoming[].class);
            try (MediaPrefetch media = prefetchMedia(pending)) {
                for (Incoming message : pending) {
                    receive(message, media);
                    received.accept(message.senderId());
                    if (yield.getAsBoolean()) return false;
                }
            }
            if (!flushAcks(yield) || yield.getAsBoolean()) return false;
            if (!syncStatuses(yield) || yield.getAsBoolean()) return false;
            boolean hadGroups=!groups.conversations().isEmpty();
            boolean groupsFinished = groups.sync(yield, received);
            if (!hadGroups && !groups.conversations().isEmpty()) nextKeyCheck=0;
            if (!groupsFinished || yield.getAsBoolean()) return false;
            refreshProfiles();
            if (yield.getAsBoolean()) return false;
            photos.sync();
            if (yield.getAsBoolean()) return false;
            online = true;
            onboarding.refresh();
            return true;
        } catch (RelayApi.ApiFailure failure) {
            online = false;
            if (failure.status == 401) invalidateToken();
            throw failure;
        } catch (IOException failure) { online = false; throw failure; }
    }

    private boolean syncStatuses(BooleanSupplier yield) throws Exception {
        Map<UUID, String> known = new LinkedHashMap<>();
        visitLiveEntries(null, entry -> { if (entry.outgoing() && entry.groupEpoch() == null) known.put(entry.id(), entry.state()); });
        List<String> ids = known.keySet().stream().map(UUID::toString).toList();
        List<Status> changed = new ArrayList<>();
        boolean finished = true;
        for (int offset = 0; offset < ids.size(); offset += 50) {
            if (yield.getAsBoolean()) { finished = false; break; }
            String batch = String.join(",", ids.subList(offset, Math.min(ids.size(), offset + 50)));
            for (Status status : api.call("GET", "/messages/status?ids=" + batch, null, Status[].class)) {
                if (status.state() == null || !RELAY_STATES.contains(status.state())) continue;
                String previous = known.replace(status.id(), status.state());
                if (previous != null && !previous.equals(status.state())) changed.add(status);
            }
        }
        if (!changed.isEmpty()) vault.transaction(() -> {
            for (Status status : changed) {
                Entry entry = read("entry/" + status.id(), Entry.class);
                if (entry != null && entry.outgoing() && !entry.state().equals(status.state()))
                    write("entry/" + entry.id(), entry.withState(status.state()));
            }
            return null;
        });
        return finished;
    }

    private static final Set<String> RELAY_STATES = Set.of("QUEUED", "DELIVERED", "READ", "DELETED");

    void connect(Runnable wake) { this.wake = wake; reconnect(); }
    void reconnect() {
        long now = android.os.SystemClock.elapsedRealtime();
        if (cancelled || wake == null || !accessReady() || realtimeReady || now < nextConnect) return;
        nextConnect = now + 10_000;
        long generation = ++connectionGeneration;
        if (socket != null) socket.cancel();
        socket = api.events(wake, connected -> {
            if (generation != connectionGeneration) return;
            realtimeReady = connected;
            if (!connected) presence.disconnected();
        });
    }
        void pushToken(String token) throws Exception { api.call("POST", "/devices/push", Map.of("token", token, "routeHints", true), Void.class); }
    void disablePush() throws Exception { api.call("DELETE", "/devices/push", null, Void.class); }

        UUID openNotification(String reference) throws Exception {
        if (!authenticated() || !PushService.validReference(reference)) return null;
        NotificationDestination destination;
        try { destination = api.call("POST", "/notifications/resolve", Map.of("reference", reference), NotificationDestination.class); }
        catch (RelayApi.ApiFailure failure) { if (failure.status == 404 || failure.status == 410) return null; throw failure; }
        if (destination == null || !account.userId().equals(destination.userId()) || !account.deviceId().equals(destination.deviceId())
            || destination.conversationId() == null || destination.messageId() == null || destination.expiresAt() <= System.currentTimeMillis()
            || destination.expiresAt() > System.currentTimeMillis() + PushService.ROUTE_LIFETIME) return null;
        sync();
        return notificationConversation(destination);
        }

        UUID notificationConversation(NotificationDestination destination) throws Exception {
        if (!authenticated() || destination == null || !account.userId().equals(destination.userId()) || !account.deviceId().equals(destination.deviceId())
            || destination.expiresAt() <= System.currentTimeMillis() || destination.messageId() == null || destination.conversationId() == null) return null;
        Entry entry = read("entry/" + destination.messageId(), Entry.class);
        if (entry == null || entry.outgoing() || !entry.peerId().equals(destination.conversationId()) || entry.expiresAt() <= System.currentTimeMillis()
            || !entry.state().equals("DELIVERED") || entry.keyOwner() != null && !account.userId().equals(entry.keyOwner())
            || safety.isBlocked(entry.groupEpoch() == null ? entry.peerId() : entry.senderId())
            || !vault.names("body/").contains("body/" + entry.id())) return null;
        if (entry.groupEpoch() != null) {
            GroupChat.Conversation group = groups.get(entry.peerId());
            return groups.ready(group) ? entry.peerId() : null;
        }
        Peer peer = peers().stream().filter(value -> value.userId().equals(entry.peerId())).findFirst().orElse(null);
        if (peer == null || !signal.isVerified(peer.userId())) return null;
        Contact current;
        try { current = api.call("GET", "/users/id/" + peer.userId(), null, Contact.class); }
        catch (RelayApi.ApiFailure failure) { if (failure.status == 404) return null; throw failure; }
        if (current == null || !peer.userId().equals(current.userId()) || !peer.deviceId().equals(current.deviceId())
            || !peer.identityKey().equals(current.identityKey())) return null;
        signal.verifyPeer(peer.userId(), Base64.getDecoder().decode(peer.identityKey()));
        return peer.userId();
        }

    private Renewal prepareRenewal(Account owner) throws Exception {
        Renewal pending = read("session-renewal", Renewal.class);
        if (pending != null && pending.expiresAt() > System.currentTimeMillis() && owner.refreshToken().equals(pending.token())
                && pending.next() != null && pending.next().matches("[A-Za-z0-9_-]{43}") && !pending.next().equals(pending.token())) return pending;
        byte[] entropy = new byte[32]; new java.security.SecureRandom().nextBytes(entropy);
        String next;
        try { next = Base64.getUrlEncoder().withoutPadding().encodeToString(entropy); }
        finally { Arrays.fill(entropy, (byte) 0); }
        Renewal prepared = new Renewal(owner.refreshToken(), next, owner.refreshExpiresAt());
        vault.transaction(() -> { write("session-renewal", prepared); return null; });
        return prepared;
    }

    private void refreshSession(boolean rejected) throws Exception {
        safety.requireNotDeleting();
        if (!rejected && accessReady()) return;
        if (!remembered()) { invalidateToken(); throw new RelayApi.ApiFailure(401); }
        Account previous = account;
        Renewal pending = prepareRenewal(previous);
        Token token;
        try { token = api.call("POST", "/auth/refresh", new Refresh(pending.token(), pending.next()), Token.class); }
        catch (RelayApi.ApiFailure failure) {
            if (failure.status != 401) { if (failure.status == 403) invalidateToken(); throw failure; }
            Account recovering = new Account(previous.origin(), previous.handle(), previous.userId(), previous.deviceId(), "", 0, true, pending.next(), previous.refreshExpiresAt());
            vault.transaction(() -> { write("account", recovering); vault.remove("session-renewal"); return null; });
            account = recovering; api.token(null);
            pending = prepareRenewal(recovering);
            try { token = api.call("POST", "/auth/refresh", new Refresh(pending.token(), pending.next()), Token.class); }
            catch (RelayApi.ApiFailure recoveryFailure) {
                if (recoveryFailure.status == 401 || recoveryFailure.status == 403) invalidateToken();
                throw recoveryFailure;
            }
        }
        long now = System.currentTimeMillis();
        if (token == null || !previous.userId().equals(token.userId()) || !previous.deviceId().equals(token.deviceId())
                || token.accessToken() == null || !token.accessToken().matches("[A-Za-z0-9_-]{43}")
                || token.refreshToken() == null || !token.refreshToken().matches("[A-Za-z0-9_-]{43}")
                || !token.refreshToken().equals(pending.next()) || token.accessToken().equals(token.refreshToken())
                || token.expiresAt() <= now + 5000 || token.expiresAt() > now + 3_660_000
                || token.refreshExpiresAt() <= token.expiresAt() || token.refreshExpiresAt() > now + 2_592_060_000L) {
            invalidateToken();
            throw new SecurityException("Renewed session does not match the saved account");
        }
        Account updated = new Account(previous.origin(), previous.handle(), previous.userId(), previous.deviceId(), token.accessToken(), token.expiresAt(), true, token.refreshToken(), token.refreshExpiresAt());
        vault.transaction(() -> { write("account", updated); vault.remove("session-renewal"); return null; });
        account = updated;
        api.token(token.accessToken());
        connectionGeneration++; realtimeReady = false; nextConnect = 0;
        presence.disconnected();
        if (socket != null) socket.cancel();
        socket = null;
        if (wake != null) connect(wake);
    }

    /** Lets a background upload start with a token that will outlive it, without ending a still-usable session. */
    void renewAccessIfExpiringWithin(long millis) throws Exception {
        if (account == null || api == null || !authenticated()) throw new SecurityException("Sign in before using backup");
        if (accessReady() && account.expiresAt() - System.currentTimeMillis() >= millis) return;
        if (remembered()) refreshSession(true);
        else if (!accessReady()) throw new RelayApi.ApiFailure(401);
    }

    void invalidateToken() throws Exception {
        safety.requireNotDeleting();
        if (account == null) return;
        PhotoSharingService.endFor(account.userId(), null);
        connectionGeneration++; realtimeReady = false;
        presence.disconnected();
        account = new Account(account.origin(), account.handle(), account.userId(), account.deviceId(), "", 0, account.enrolled());
        if (socket != null) socket.cancel();
        socket = null;
        online = false;
        api.token(null);
        vault.transaction(() -> { write("account", account); vault.remove("session-renewal"); return null; });
    }

    void logout() throws Exception {
        safety.requireNotDeleting();
        if (account != null) PhotoSharingService.endFor(account.userId(), null);
        try {
            try { if (authenticated()) flushAcks(); }
            catch (IOException failure) { online = false; }
            finally { if (api != null && account != null && (remembered() || (account.accessToken() != null && !account.accessToken().isEmpty()))) api.call("POST", "/auth/logout", null, Void.class); }
        }
        catch (IOException failure) { online = false; }
        finally {
            try {
                if (account != null) {
                    Account signedOut = new Account(account.origin(), account.handle(), account.userId(), account.deviceId(), "", 0, account.enrolled());
                    vault.transaction(() -> { write("account", signedOut); vault.remove("session-renewal"); vault.saveAccount(signedOut.userId()); return null; });
                }
            } finally { online = false; close(); }
        }
    }

    void pauseForAccountDeletion() {
        if (account != null) PhotoSharingService.endFor(account.userId(), null);
        connectionGeneration++; realtimeReady = false;
        presence.disconnected();
        if (socket != null) socket.cancel();
        socket = null;
        online = false;
    }

    void finishAccountDeletion() {
        pauseForAccountDeletion();
        presence.foreground(false);
        if (api != null) api.close();
        api = null;
        signal = null;
        account = null;
        wake = null;
    }

    void cancelPendingRequests() {
        cancelled = true;
        connectionGeneration++; realtimeReady = false;
        presence.foreground(false);
        if (socket != null) socket.cancel();
        RelayApi current = api;
        if (current != null) current.cancelRequests();
    }

    @Override public void close() {
        cancelPendingRequests();
        if (api != null) api.close();
        socket = null;
        wake = null;
        api = null;
        signal = null;
        account = null;
        parsedEntries.clear();
        readWords.clear();
        vault.close();
    }
}