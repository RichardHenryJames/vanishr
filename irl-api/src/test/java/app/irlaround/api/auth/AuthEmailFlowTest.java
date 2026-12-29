package app.irlaround.api.auth;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.coretest.CoreIntegrationTest;
import app.irlaround.api.security.Tokens;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Email sign-in: codes, attempts, expiry, limits, the account a first sign-in creates, and what must never be logged. */
class AuthEmailFlowTest extends CoreIntegrationTest {
    @Autowired app.irlaround.api.security.Accounts accounts;

    @Test
    void startAlwaysAnswersTheSameWhetherOrNotAnAccountExists() throws Exception {
        Session existing = newSession("known");
        Result forExisting = start(existing.email());
        Result forStranger = start(uniqueEmail("stranger"));
        assertEquals(204, forExisting.status());
        assertEquals(204, forStranger.status());
        assertEquals(forExisting.body(), forStranger.body());
        assertEquals(forExisting.header("Cache-Control"), forStranger.header("Cache-Control"));
        assertEquals("no-store", forStranger.header("Cache-Control"));
    }

    @Test
    void theWebServerVouchesForTheVisitorOnlyWithItsSecret() throws Exception {
        for (int i = 0; i < 10; i++) assertEquals(204, startAs("203.0.113.1", PROXY_SECRET).status());
        assertEquals(429, startAs("203.0.113.1", PROXY_SECRET).status());
        assertEquals(204, startAs("203.0.113.2", PROXY_SECRET).status(), "each visitor has their own allowance");

        for (int i = 0; i < 10; i++) assertEquals(204, start(uniqueEmail("direct")).status());
        assertEquals(429, startAs("203.0.113.3", "not-the-secret-not-the-secret-not-the").status(), "a wrong secret counts as the caller's own address");
    }

    private Result startAs(String visitor, String secret) throws Exception {
        return call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/v1/auth/email/start")
                .header("X-Irl-Client-Ip", visitor).header("X-Irl-Proxy-Secret", secret), null, Map.of("email", uniqueEmail("web")));
    }

    @Test
    void theDailyMailBudgetStopsNewCodesForEveryone() throws Exception {
        for (int i = 0; i < AuthController.CODES_PER_DAY; i++) rateLimits.require("otp-all", AuthController.CODES_PER_DAY, 86_400);
        assertEquals(429, start(uniqueEmail("budget")).status());
    }

    @Test
    void startRejectsAMalformedAddressButNothingElse() throws Exception {
        for (String bad : List.of("", "not-an-email", "a@b", "two@@test.invalid", "spaces in@test.invalid")) {
            Result result = start(bad);
            assertEquals(400, result.status(), bad);
            assertEquals("validation_failed", result.json().at("/error/code").asText());
            assertNotNull(result.json().at("/error/fields/email").textValue());
        }
        assertEquals(400, post("/v1/auth/email/start", null, "{}").status());
        assertEquals(400, post("/v1/auth/email/start", null, "{\"email\":\"a@test.invalid\",\"extra\":1}").status());
        assertEquals(400, post("/v1/auth/email/start", null, "not json").status());
    }

    @Test
    void firstSignInCreatesACompleteAccount() throws Exception {
        String email = uniqueEmail("mia.rossi");
        JsonNode auth = signIn(email);
        JsonNode user = auth.get("user");
        assertTrue(auth.get("isNewUser").asBoolean());
        assertEquals(email, user.get("email").asText());
        assertTrue(user.get("emailVerified").asBoolean());
        assertTrue(user.get("adultConfirmed").asBoolean());
        assertFalse(user.get("onboardingDone").asBoolean());
        assertEquals("user", user.get("role").asText());
        assertTrue(user.get("username").asText().matches("[a-z0-9_.]{3,30}"), user.get("username").asText());
        assertTrue(user.get("username").asText().startsWith("mia.rossi"));
        assertTrue(user.get("displayName").asText().startsWith("Mia Rossi"));
        assertTrue(user.get("referralCode").asText().matches("[A-Z2-9]{8}"));
        assertEquals("followers", user.at("/profile/goingVisibility").asText());
        assertEquals("public", user.at("/profile/visibility").asText());
        assertEquals(0, user.get("interestIds").size());
        Duration lifetime = Duration.between(Instant.now(), Instant.parse(auth.get("accessTokenExpiresAt").asText()));
        assertTrue(lifetime.toMinutes() >= 14 && lifetime.toMinutes() <= 15, lifetime.toString());
        UUID id = UUID.fromString(user.get("id").asText());
        assertEquals(id, tokens.verify(auth.get("accessToken").asText()));

        assertEquals(1, db.count("SELECT count(*) FROM irl.user_profiles WHERE user_id = :u", Db.p("u", id)));
        assertEquals(1, db.count("SELECT count(*) FROM irl.user_preferences WHERE user_id = :u", Db.p("u", id)));
        assertEquals(1, db.count("SELECT count(*) FROM irl.auth_identities WHERE user_id = :u AND provider = 'email' AND subject = :e",
                Db.p("u", id, "e", email)));
        assertTrue(db.exists("SELECT 1 FROM irl.users WHERE id = :u AND adult_confirmed_at IS NOT NULL AND email_verified_at IS NOT NULL",
                Db.p("u", id)));
    }

    @Test
    void theSecondSignInFindsTheSameAccountAndIsNotNew() throws Exception {
        Session first = newSession("again");
        JsonNode second = signIn(first.email());
        assertFalse(second.get("isNewUser").asBoolean());
        assertEquals(first.user().id().toString(), second.at("/user/id").asText());
        assertEquals(1, db.count("SELECT count(*) FROM irl.users WHERE email = CAST(:e AS citext)", Db.p("e", first.email())));
        assertEquals(1, db.count("SELECT count(*) FROM irl.auth_identities WHERE user_id = :u", Db.p("u", first.user().id())));
    }

    @Test
    void addressesAreCaseInsensitive() throws Exception {
        Session first = newSession("mixed");
        JsonNode again = signIn(first.email().toUpperCase());
        assertEquals(first.user().id().toString(), again.at("/user/id").asText());
    }

    @Test
    void aNewAccountNeedsAdultConfirmationAndTheCodeSurvivesTheRefusal() throws Exception {
        String email = uniqueEmail("minor");
        assertEquals(204, start(email).status());
        String code = lastCode(email);
        for (Boolean answer : new Boolean[]{null, false}) {
            Result refused = verify(email, code, answer, null);
            assertEquals(400, refused.status());
            assertNotNull(refused.json().at("/error/fields/adultConfirmed").textValue());
        }
        assertEquals(0, db.count("SELECT count(*) FROM irl.users WHERE email = CAST(:e AS citext)", Db.p("e", email)));
        Result accepted = verify(email, code, true, null);
        assertEquals(200, accepted.status(), accepted.body());
        assertTrue(accepted.json().get("isNewUser").asBoolean());
    }

    @Test
    void anExistingAccountDoesNotNeedToConfirmAgain() throws Exception {
        String email = uniqueEmail("veteran");
        db.update("INSERT INTO irl.users (email, email_verified_at, username, display_name, referral_code) VALUES (CAST(:e AS citext), now(), :u, 'Vet', :c)",
                Db.p("e", email, "u", "vet" + email.substring(7, 14), "c", app.irlaround.api.common.Text.code(8)));
        assertEquals(204, start(email).status());
        Result result = verify(email, lastCode(email), null, null);
        assertEquals(200, result.status(), result.body());
        assertFalse(result.json().get("isNewUser").asBoolean());
        assertFalse(result.json().at("/user/adultConfirmed").asBoolean());
    }

    @Test
    void aWrongCodeIsRefusedWithoutSayingWhy() throws Exception {
        String email = uniqueEmail("wrong");
        assertEquals(204, start(email).status());
        String code = lastCode(email);
        Result wrong = verify(email, other(code), true, null);
        assertEquals(400, wrong.status());
        assertNotNull(wrong.json().at("/error/fields/code").textValue());
        Result neverSent = verify(uniqueEmail("nobody"), "123456", true, null);
        assertEquals(400, neverSent.status());
        assertEquals(wrong.json().at("/error/fields/code").asText(), neverSent.json().at("/error/fields/code").asText());
        assertEquals(400, verify(email, "12345", true, null).status());
        assertEquals(400, verify(email, "abcdef", true, null).status());
        assertEquals(200, verify(email, code, true, null).status());
    }

    @Test
    void theFifthWrongAttemptKillsTheCodeEvenForTheRightOne() throws Exception {
        String email = uniqueEmail("guess");
        assertEquals(204, start(email).status());
        String code = lastCode(email);
        for (int attempt = 1; attempt <= 5; attempt++) assertEquals(400, verify(email, other(code), true, null).status());
        assertEquals(5, db.value("SELECT attempts FROM irl.email_otps WHERE email = CAST(:e AS citext)", Db.p("e", email), Integer.class));
        Result late = verify(email, code, true, null);
        assertEquals(400, late.status());
        assertEquals(0, db.count("SELECT count(*) FROM irl.users WHERE email = CAST(:e AS citext)", Db.p("e", email)));
    }

    @Test
    void fourWrongAttemptsStillAllowTheRightCode() throws Exception {
        String email = uniqueEmail("almost");
        assertEquals(204, start(email).status());
        String code = lastCode(email);
        for (int attempt = 1; attempt <= 4; attempt++) assertEquals(400, verify(email, other(code), true, null).status());
        assertEquals(200, verify(email, code, true, null).status());
    }

    @Test
    void anExpiredCodeIsRefused() throws Exception {
        String email = uniqueEmail("late");
        assertEquals(204, start(email).status());
        String code = lastCode(email);
        db.update("UPDATE irl.email_otps SET expires_at = now() - interval '1 second' WHERE email = CAST(:e AS citext)", Db.p("e", email));
        assertEquals(400, verify(email, code, true, null).status());
    }

    @Test
    void theCodeLivesTenMinutes() throws Exception {
        String email = uniqueEmail("ttl");
        assertEquals(204, start(email).status());
        long seconds = db.value("SELECT extract(epoch FROM expires_at - created_at)::bigint FROM irl.email_otps WHERE email = CAST(:e AS citext)",
                Db.p("e", email), Long.class);
        assertEquals(600, seconds);
    }

    @Test
    void aCodeWorksOnlyOnce() throws Exception {
        String email = uniqueEmail("once");
        assertEquals(204, start(email).status());
        String code = lastCode(email);
        assertEquals(200, verify(email, code, true, null).status());
        assertEquals(400, verify(email, code, true, null).status());
    }

    @Test
    void aNewCodeReplacesTheOldOne() throws Exception {
        String email = uniqueEmail("replace");
        assertEquals(204, start(email).status());
        String first = lastCode(email);
        assertEquals(204, start(email).status());
        String second = lastCode(email);
        org.junit.jupiter.api.Assumptions.assumeTrue(!first.equals(second));
        assertEquals(400, verify(email, first, true, null).status());
        assertEquals(200, verify(email, second, true, null).status());
    }

    @Test
    void aCodeBelongsToItsAddress() throws Exception {
        String one = uniqueEmail("one");
        String two = uniqueEmail("two");
        assertEquals(204, start(one).status());
        assertEquals(204, start(two).status());
        assertEquals(400, verify(two, lastCode(one), true, null).status());
    }

    @Test
    void codesAreStoredOnlyAsAKeyedHash() throws Exception {
        String email = uniqueEmail("hash");
        assertEquals(204, start(email).status());
        String code = lastCode(email);
        byte[] stored = db.value("SELECT code_hash FROM irl.email_otps WHERE email = CAST(:e AS citext)", Db.p("e", email), byte[].class);
        assertArrayEquals(tokens.hmac(email + ":" + code), stored);
        assertFalse(java.util.Arrays.equals(Tokens.sha256(code), stored), "a plain hash of six digits could be reversed");
        assertTrue(code.matches("[0-9]{6}"));
    }

    @Test
    void startSilentlySendsNothingBeyondThreeCodesPerAddressInTenMinutes() throws Exception {
        String email = uniqueEmail("burst");
        String third = null;
        for (int i = 1; i <= 3; i++) {
            assertEquals(204, start(email).status());
            third = lastCode(email);
        }
        for (int i = 0; i < 3; i++) assertEquals(204, start(email).status());
        assertEquals(3, db.count("SELECT count(*) FROM irl.email_otps WHERE email = CAST(:e AS citext)", Db.p("e", email)));
        assertEquals(third, lastCode(email), "no fourth code was sent");
        assertEquals(200, verify(email, third, true, null).status());
    }

    @Test
    void startIsLimitedPerClient() throws Exception {
        for (int i = 0; i < 10; i++) assertEquals(204, start(uniqueEmail("flood")).status());
        Result limited = start(uniqueEmail("flood"));
        assertEquals(429, limited.status());
        assertEquals("rate_limited", limited.json().at("/error/code").asText());
        assertNotNull(limited.header("Retry-After"));
    }

    @Test
    void verifyIsLimitedPerClient() throws Exception {
        for (int i = 0; i < 10; i++) assertEquals(400, verify(uniqueEmail("guesser"), "123456", true, null).status());
        Result limited = verify(uniqueEmail("guesser"), "123456", true, null);
        assertEquals(429, limited.status());
        assertNotNull(limited.header("Retry-After"));
    }

    @Test
    void verifyRejectsIncompleteRequests() throws Exception {
        assertEquals(400, post("/v1/auth/email/verify", null, Map.of("code", "123456")).status());
        assertEquals(400, post("/v1/auth/email/verify", null, Map.of("email", "x@test.invalid")).status());
        assertEquals(400, post("/v1/auth/email/verify", null, "{\"email\":\"x@test.invalid\",\"code\":\"123456\",\"surprise\":true}").status());
    }

    @Test
    void suspendedAndDeletedAccountsCannotSignIn() throws Exception {
        for (String status : List.of("suspended", "deleted")) {
            Session session = newSession(status);
            db.update("UPDATE irl.users SET status = :s WHERE id = :id", Db.p("s", status, "id", session.user().id()));
            accounts.invalidate(session.user().id());
            assertEquals(204, start(session.email()).status(), "the address is not revealed either way");
            Result refused = verify(session.email(), lastCode(session.email()), true, null);
            assertEquals(403, refused.status(), status);
            assertEquals("forbidden", refused.json().at("/error/code").asText());
            assertEquals(401, post("/v1/auth/refresh", null, Map.of("refreshToken", session.refreshToken())).status());
            assertEquals(401, get("/v1/me", session.user()).status());
        }
    }

    @Test
    void theDevelopmentEndpointHidesUnknownAddresses() throws Exception {
        var unknown = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/v1/dev/last-email-code")
                .param("email", uniqueEmail("silent")), null, null);
        assertEquals(404, unknown.status());
    }

    @Test
    void neitherTheAddressNorTheCodeIsEverLogged() throws Exception {
        // Our own code is checked at every level; frameworks are configured by the application (production logs warnings only).
        ch.qos.logback.classic.Logger ours = (ch.qos.logback.classic.Logger) LoggerFactory.getLogger("app.irlaround");
        ListAppender<ILoggingEvent> captured = new ListAppender<>();
        captured.start();
        Level before = ours.getLevel();
        ours.setLevel(Level.ALL);
        ours.addAppender(captured);
        String email = uniqueEmail("private.person");
        String code;
        try {
            assertEquals(204, start(email).status());
            code = lastCode(email);
            verify(email, other(code), true, null);
            assertEquals(200, verify(email, code, true, "ABCDEFGH").status());
            verify(email, code, true, null);
        } finally {
            ours.detachAppender(captured);
            ours.setLevel(before);
        }
        String local = email.substring(0, email.indexOf('@'));
        for (ILoggingEvent event : captured.list) {
            String text = event.getFormattedMessage() + " " + (event.getThrowableProxy() == null ? "" : event.getThrowableProxy().getMessage())
                    + " " + event.getMDCPropertyMap() + " " + java.util.Arrays.toString(event.getArgumentArray());
            assertFalse(text.contains(code), "the code appeared in a log line from " + event.getLoggerName());
            assertFalse(text.contains(local), "the address appeared in a log line from " + event.getLoggerName());
        }
    }

    /** A six digit string that differs from {@code code}. */
    private static String other(String code) {
        return code.equals("000000") ? "000001" : "000000";
    }
}
