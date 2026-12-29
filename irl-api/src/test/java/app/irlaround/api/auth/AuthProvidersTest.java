package app.irlaround.api.auth;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.coretest.CoreIntegrationTest;
import app.irlaround.api.coretest.CoreTestConfig;
import app.irlaround.api.coretest.TestPki;
import app.irlaround.api.coretest.TestPki.Claims;
import app.irlaround.api.security.Tokens;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Google and Apple sign-in against generated keys, account linking by verified email, referrals and first sign-in races. */
class AuthProvidersTest extends CoreIntegrationTest {
    @Autowired app.irlaround.api.security.Accounts accounts;

    private static String subject() {
        return "sub-" + Text.random("0123456789abcdef", 16);
    }

    private static String googleToken(Claims claims) {
        return TestPki.token(TestPki.GOOGLE, TestPki.GOOGLE_KEY_ID, claims);
    }

    private static String appleToken(Claims claims) {
        return TestPki.token(TestPki.APPLE, TestPki.APPLE_KEY_ID, claims);
    }

    private Result google(String idToken, Boolean adult, String referral) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("idToken", idToken);
        if (adult != null) body.put("adultConfirmed", adult);
        if (referral != null) body.put("referralCode", referral);
        return post("/v1/auth/google", null, body);
    }

    private Result apple(String identityToken, String fullName, String nonce, Boolean adult, String referral) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("identityToken", identityToken);
        if (fullName != null) body.put("fullName", fullName);
        if (nonce != null) body.put("nonce", nonce);
        if (adult != null) body.put("adultConfirmed", adult);
        if (referral != null) body.put("referralCode", referral);
        return post("/v1/auth/apple", null, body);
    }

    // ------------------------------------------------------------------ Google

    @Test
    void aGoogleSignInCreatesAnAccountFromTheProfile() throws Exception {
        String sub = subject();
        String email = uniqueEmail("gita");
        Result result = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, sub, email).name("Gita Menon")), true, null);
        assertEquals(200, result.status(), result.body());
        JsonNode auth = result.json();
        assertTrue(auth.get("isNewUser").asBoolean());
        assertEquals("Gita Menon", auth.at("/user/displayName").asText());
        assertTrue(auth.at("/user/username").asText().startsWith("gita.menon"));
        assertEquals(email, auth.at("/user/email").asText());
        assertTrue(auth.at("/user/emailVerified").asBoolean());
        assertEquals(1, db.count("SELECT count(*) FROM irl.auth_identities WHERE provider = 'google' AND subject = :s AND user_id = :u",
                Db.p("s", sub, "u", UUID.fromString(auth.at("/user/id").asText()))));
        assertEquals(200, get("/v1/me", userOf(auth)).status());
    }

    @Test
    void theAndroidClientIdIsAcceptedToo() throws Exception {
        Result result = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_ANDROID_CLIENT, subject(), uniqueEmail("droid"))), true, null);
        assertEquals(200, result.status(), result.body());
    }

    @Test
    void aReturningGoogleUserIsNotNewAndNeedsNoConfirmation() throws Exception {
        String sub = subject();
        Claims claims = Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, sub, uniqueEmail("back"));
        JsonNode first = google(googleToken(claims), true, null).json();
        Result second = google(googleToken(claims), null, null);
        assertEquals(200, second.status(), second.body());
        assertFalse(second.json().get("isNewUser").asBoolean());
        assertEquals(first.at("/user/id").asText(), second.json().at("/user/id").asText());
    }

    @Test
    void googleTokensThatAreWrongInAnyWayAreRefused() throws Exception {
        String sub = subject();
        String email = uniqueEmail("bad");
        Claims good = Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, sub, email);
        Map<String, String> bad = new LinkedHashMap<>();
        bad.put("wrong audience", googleToken(good.audience("someone-elses-client.apps.googleusercontent.com")));
        bad.put("expired", googleToken(good.expires(Instant.now().minusSeconds(300))));
        bad.put("bad signature", TestPki.token(TestPki.STRANGER, TestPki.GOOGLE_KEY_ID, good));
        bad.put("wrong issuer", googleToken(good.issuer("https://evil.example")));
        bad.put("garbage", "not.a.token");
        bad.put("empty", "");
        for (var entry : bad.entrySet()) {
            Result result = google(entry.getValue(), true, null);
            assertEquals(401, result.status(), entry.getKey());
            assertEquals("unauthorized", result.json().at("/error/code").asText(), entry.getKey());
        }
        assertEquals(0, db.count("SELECT count(*) FROM irl.auth_identities WHERE subject = :s", Db.p("s", sub)));
        assertEquals(401, post("/v1/auth/google", null, "{}").status());
        assertEquals(401, google("x".repeat(5000), true, null).status());
    }

    @Test
    void aNewGoogleAccountNeedsAdultConfirmation() throws Exception {
        String sub = subject();
        Result refused = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, sub, uniqueEmail("kid"))), null, null);
        assertEquals(400, refused.status());
        assertNotNull(refused.json().at("/error/fields/adultConfirmed").textValue());
        assertEquals(0, db.count("SELECT count(*) FROM irl.auth_identities WHERE subject = :s", Db.p("s", sub)));
    }

    @Test
    void anUnverifiedGoogleEmailIsNeverUsedToFindOrClaimAnAccount() throws Exception {
        Session victim = newSession("victim");
        Result result = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, subject(), victim.email()).verified(false)), true, null);
        assertEquals(200, result.status(), result.body());
        assertTrue(result.json().get("isNewUser").asBoolean());
        assertNotEquals(victim.user().id().toString(), result.json().at("/user/id").asText());
        assertTrue(result.json().at("/user/email").isNull());
        assertEquals(victim.user().id(), db.value("SELECT id FROM irl.users WHERE email = CAST(:e AS citext)", Db.p("e", victim.email()), UUID.class));
    }

    @Test
    void googleSignInLinksToTheAccountWithTheSameVerifiedEmail() throws Exception {
        Session existing = newSession("linked");
        String sub = subject();
        Result result = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, sub, existing.email())), null, null);
        assertEquals(200, result.status(), result.body());
        assertFalse(result.json().get("isNewUser").asBoolean());
        assertEquals(existing.user().id().toString(), result.json().at("/user/id").asText());
        assertEquals(List.of("email", "google"), db.column("SELECT provider FROM irl.auth_identities WHERE user_id = :u ORDER BY provider",
                Db.p("u", existing.user().id()), String.class));
        // and the other way round: the email code now finds the same account
        assertEquals(existing.user().id().toString(), signIn(existing.email()).at("/user/id").asText());
    }

    @Test
    void anEmailCodeLinksToAnAccountThatStartedWithGoogle() throws Exception {
        String email = uniqueEmail("gfirst");
        JsonNode first = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, subject(), email)), true, null).json();
        JsonNode viaEmail = signIn(email);
        assertFalse(viaEmail.get("isNewUser").asBoolean());
        assertEquals(first.at("/user/id").asText(), viaEmail.at("/user/id").asText());
    }

    @Test
    void usernamesStayUniqueWhenTwoPeopleShareAName() throws Exception {
        String name = "Twin Name " + Text.random("abcdefghjkmnpqrstuvwxyz", 6);
        JsonNode one = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, subject(), uniqueEmail("t1")).name(name)), true, null).json();
        JsonNode two = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, subject(), uniqueEmail("t2")).name(name)), true, null).json();
        assertNotEquals(one.at("/user/username").asText(), two.at("/user/username").asText());
        assertTrue(two.at("/user/username").asText().matches("[a-z0-9_.]{3,30}"));
        assertEquals(name, two.at("/user/displayName").asText());
    }

    @Test
    void aVeryLongOrUnusableProviderNameIsMadeSafe() throws Exception {
        String longName = "Ana ".repeat(40);
        JsonNode auth = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, subject(), uniqueEmail("long")).name(longName)), true, null).json();
        assertTrue(auth.at("/user/displayName").asText().length() <= 60);
        JsonNode symbols = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, subject(), uniqueEmail("sym")).name("!!! ???")), true, null).json();
        assertTrue(symbols.at("/user/username").asText().matches("[a-z0-9_.]{3,30}"), symbols.at("/user/username").asText());
        JsonNode devanagari = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, subject(), uniqueEmail("hindi")).name("आरव शर्मा")), true, null).json();
        assertEquals("आरव शर्मा", devanagari.at("/user/displayName").asText());
        assertTrue(devanagari.at("/user/username").asText().matches("[a-z0-9_.]{3,30}"), devanagari.at("/user/username").asText());
    }

    @Test
    void concurrentFirstSignInsOfTheSamePersonCreateOneAccount() throws Exception {
        String name = "Racer " + Text.random("abcdefghjkmnpqrstuvwxyz", 8);
        String token = googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, subject(), uniqueEmail("race")).name(name).verified(false));
        var pool = Executors.newFixedThreadPool(4);
        try {
            var barrier = new java.util.concurrent.CyclicBarrier(4);
            Callable<Result> call = () -> {
                barrier.await();
                return google(token, true, null);
            };
            var futures = List.of(pool.submit(call), pool.submit(call), pool.submit(call), pool.submit(call));
            java.util.Set<String> ids = new java.util.HashSet<>();
            for (var future : futures) {
                Result result = future.get();
                assertEquals(200, result.status(), result.body());
                ids.add(result.json().at("/user/id").asText());
            }
            assertEquals(1, ids.size(), "every request lands on the same account");
            assertEquals(1, db.count("SELECT count(*) FROM irl.users WHERE display_name = :n", Db.p("n", name)), "no orphan duplicates");
        } finally {
            pool.shutdownNow();
        }
    }

    // ------------------------------------------------------------------ Apple

    @Test
    void anAppleSignInCreatesAnAccountAndUsesTheNameTheAppSent() throws Exception {
        String sub = subject();
        String email = uniqueEmail("apple");
        Result result = apple(appleToken(Claims.apple(CoreTestConfig.APPLE_CLIENT, sub, email)), "Isha Verma", null, true, null);
        assertEquals(200, result.status(), result.body());
        assertTrue(result.json().get("isNewUser").asBoolean());
        assertEquals("Isha Verma", result.json().at("/user/displayName").asText());
        assertEquals(email, result.json().at("/user/email").asText());
        assertEquals(1, db.count("SELECT count(*) FROM irl.auth_identities WHERE provider = 'apple' AND subject = :s", Db.p("s", sub)));
        Result again = apple(appleToken(Claims.apple(CoreTestConfig.APPLE_CLIENT, sub, email)), null, null, null, null);
        assertFalse(again.json().get("isNewUser").asBoolean());
    }

    @Test
    void appleTokensThatAreWrongInAnyWayAreRefused() throws Exception {
        Claims good = Claims.apple(CoreTestConfig.APPLE_CLIENT, subject(), uniqueEmail("applebad"));
        Map<String, String> bad = new LinkedHashMap<>();
        bad.put("wrong audience", appleToken(good.audience("com.someone.else")));
        bad.put("expired", appleToken(good.expires(Instant.now().minusSeconds(300))));
        bad.put("bad signature", TestPki.token(TestPki.STRANGER, TestPki.APPLE_KEY_ID, good));
        bad.put("unknown key id", TestPki.token(TestPki.APPLE, "rotated-away", good));
        bad.put("wrong issuer", appleToken(good.issuer("https://accounts.google.com")));
        bad.put("garbage", "a.b.c");
        for (var entry : bad.entrySet()) {
            Result result = apple(entry.getValue(), null, null, true, null);
            assertEquals(401, result.status(), entry.getKey());
        }
        assertEquals(401, post("/v1/auth/apple", null, "{}").status());
    }

    @Test
    void anHmacTokenSignedWithTheServersPublicKeyIsRefused() throws Exception {
        var claims = new com.nimbusds.jwt.JWTClaimsSet.Builder().issuer("https://appleid.apple.com").audience(CoreTestConfig.APPLE_CLIENT)
                .subject(subject()).expirationTime(java.util.Date.from(Instant.now().plusSeconds(600))).build();
        var header = new com.nimbusds.jose.JWSHeader.Builder(com.nimbusds.jose.JWSAlgorithm.HS256).keyID(TestPki.APPLE_KEY_ID).build();
        var jwt = new com.nimbusds.jwt.SignedJWT(header, claims);
        jwt.sign(new com.nimbusds.jose.crypto.MACSigner(TestPki.publicKey(TestPki.APPLE).getEncoded()));
        assertEquals(401, apple(jwt.serialize(), null, null, true, null).status());
    }

    @Test
    void theAppleNonceIsCheckedWhenTheClientSendsOne() throws Exception {
        Claims good = Claims.apple(CoreTestConfig.APPLE_CLIENT, subject(), uniqueEmail("nonce"));
        assertEquals(200, apple(appleToken(good.nonce("raw-nonce-1")), null, "raw-nonce-1", true, null).status());
        String hashed = java.util.HexFormat.of().formatHex(Tokens.sha256("raw-nonce-2"));
        assertEquals(200, apple(appleToken(Claims.apple(CoreTestConfig.APPLE_CLIENT, subject(), uniqueEmail("nonce2")).nonce(hashed)), null, "raw-nonce-2", true, null).status());
        assertEquals(401, apple(appleToken(good.nonce("raw-nonce-1")), null, "different", true, null).status());
        assertEquals(401, apple(appleToken(good), null, "expected-but-absent", true, null).status());
    }

    @Test
    void appleSignInLinksByVerifiedEmailAndRequiresAdultConfirmationForNewAccounts() throws Exception {
        Session existing = newSession("applelink");
        Result linked = apple(appleToken(Claims.apple(CoreTestConfig.APPLE_CLIENT, subject(), existing.email())), null, null, null, null);
        assertEquals(200, linked.status(), linked.body());
        assertEquals(existing.user().id().toString(), linked.json().at("/user/id").asText());
        Result refused = apple(appleToken(Claims.apple(CoreTestConfig.APPLE_CLIENT, subject(), uniqueEmail("applekid"))), null, null, null, null);
        assertEquals(400, refused.status());
        assertNotNull(refused.json().at("/error/fields/adultConfirmed").textValue());
    }

    // ------------------------------------------------------------------ accounts and requests

    @Test
    void suspendedGoogleUsersCannotSignIn() throws Exception {
        String sub = subject();
        Claims claims = Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, sub, uniqueEmail("susp"));
        UUID id = UUID.fromString(google(googleToken(claims), true, null).json().at("/user/id").asText());
        db.update("UPDATE irl.users SET status = 'suspended' WHERE id = :id", Db.p("id", id));
        accounts.invalidate(id);
        Result refused = google(googleToken(claims), true, null);
        assertEquals(403, refused.status());
        db.update("UPDATE irl.users SET status = 'deleted' WHERE id = :id", Db.p("id", id));
        assertEquals(403, google(googleToken(claims), true, null).status());
    }

    @Test
    void newAccountsGetTheLanguageOfTheRequestAndTheDeviceIsLabelled() throws Exception {
        String email = uniqueEmail("hindi.speaker");
        assertEquals(204, start(email).status());
        var request = MockMvcRequestBuilders.post("/v1/auth/email/verify").header("Accept-Language", "hi-IN,hi;q=0.9").header("X-Irl-Client", "android 1.2.0");
        Result result = call(request, null, Map.of("email", email, "code", lastCode(email), "adultConfirmed", true));
        assertEquals(200, result.status(), result.body());
        assertEquals("hi", result.json().at("/user/locale").asText());
        assertEquals("android 1.2.0", db.value("SELECT device_label FROM irl.refresh_tokens WHERE user_id = :u",
                Db.p("u", UUID.fromString(result.json().at("/user/id").asText())), String.class));
    }

    // ------------------------------------------------------------------ referrals

    private JsonNode referrals(TestUser user) throws Exception {
        return get("/v1/me/referral", user).json();
    }

    @Test
    void aValidReferralCodeIsRecordedOnceForTheNewAccount() throws Exception {
        Session referrer = newSession("referrer");
        String code = referrer.auth().at("/user/referralCode").asText();
        JsonNode referred = signIn(uniqueEmail("referred"), code.toLowerCase());
        UUID referee = UUID.fromString(referred.at("/user/id").asText());
        assertEquals(1, db.count("SELECT count(*) FROM irl.referral_signups WHERE referee_id = :r AND referrer_id = :p AND code = :c",
                Db.p("r", referee, "p", referrer.user().id(), "c", code)));
        assertEquals(referrer.user().id(), db.value("SELECT referred_by FROM irl.users WHERE id = :id", Db.p("id", referee), UUID.class));
        assertEquals(1, referrals(referrer.user()).get("signups").asInt());
        assertEquals(0, referrals(referrer.user()).get("activated").asInt());
    }

    @Test
    void aSecondSignInWithAnotherCodeChangesNothing() throws Exception {
        Session first = newSession("ref-a");
        Session second = newSession("ref-b");
        String email = uniqueEmail("sticky");
        JsonNode referred = signIn(email, first.auth().at("/user/referralCode").asText());
        rateLimits.reset();
        signIn(email, second.auth().at("/user/referralCode").asText());
        UUID referee = UUID.fromString(referred.at("/user/id").asText());
        assertEquals(1, db.count("SELECT count(*) FROM irl.referral_signups WHERE referee_id = :r", Db.p("r", referee)));
        assertEquals(first.user().id(), db.value("SELECT referrer_id FROM irl.referral_signups WHERE referee_id = :r", Db.p("r", referee), UUID.class));
        assertEquals(0, referrals(second.user()).get("signups").asInt());
    }

    @Test
    void nobodyCanReferThemselves() throws Exception {
        Session person = newSession("selfie");
        String code = person.auth().at("/user/referralCode").asText();
        rateLimits.reset();
        signIn(person.email(), code);
        assertEquals(0, db.count("SELECT count(*) FROM irl.referral_signups WHERE referee_id = :u OR referrer_id = :u", Db.p("u", person.user().id())));
        assertNull(db.value("SELECT referred_by FROM irl.users WHERE id = :id", Db.p("id", person.user().id()), UUID.class));
    }

    @Test
    void unknownAndSuspendedReferrersAreIgnoredWithoutBlockingTheSignUp() throws Exception {
        JsonNode unknown = signIn(uniqueEmail("norefer"), "ZZZZZZZZ");
        assertEquals(0, db.count("SELECT count(*) FROM irl.referral_signups WHERE referee_id = :r", Db.p("r", UUID.fromString(unknown.at("/user/id").asText()))));
        Session gone = newSession("gone");
        db.update("UPDATE irl.users SET status = 'suspended' WHERE id = :id", Db.p("id", gone.user().id()));
        JsonNode viaSuspended = signIn(uniqueEmail("viasusp"), gone.auth().at("/user/referralCode").asText());
        assertEquals(0, db.count("SELECT count(*) FROM irl.referral_signups WHERE referee_id = :r", Db.p("r", UUID.fromString(viaSuspended.at("/user/id").asText()))));
        JsonNode longCode = signIn(uniqueEmail("longcode"), "A".repeat(100));
        assertTrue(longCode.get("isNewUser").asBoolean());
    }

    @Test
    void referralsWorkThroughGoogleToo() throws Exception {
        Session referrer = newSession("ref-g");
        String code = referrer.auth().at("/user/referralCode").asText();
        Result result = google(googleToken(Claims.google(CoreTestConfig.GOOGLE_WEB_CLIENT, subject(), uniqueEmail("gref"))), true, code);
        assertEquals(200, result.status());
        assertEquals(1, referrals(referrer.user()).get("signups").asInt());
    }
}
