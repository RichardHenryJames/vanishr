package app.irlaround.api.auth;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.Db;
import app.irlaround.api.coretest.CoreIntegrationTest;
import app.irlaround.api.coretest.MutableClock;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The store-review sign-in, switched on for the core test context. The switched-off behaviour: ReviewSignInOffTest. */
class ReviewSignInTest extends CoreIntegrationTest {
    @Autowired ReviewAccess review;

    @BeforeEach
    void freeTheReviewAddress() {
        review.reset();
        db.update("DELETE FROM irl.auth_identities WHERE provider = 'email' AND subject = :e", Db.p("e", REVIEW_EMAIL));
        db.update("UPDATE irl.users SET email = NULL WHERE email = CAST(:e AS citext)", Db.p("e", REVIEW_EMAIL));
        // the database is shared: a test without the review setting may have mailed this address
        db.update("DELETE FROM irl.email_otps WHERE email = CAST(:e AS citext)", Db.p("e", REVIEW_EMAIL));
    }

    private Result enter(String code) throws Exception {
        rateLimits.reset(); // the per-client limit is not what is being tested here
        return verify(REVIEW_EMAIL, code, null, null);
    }

    private long audits(String userId) {
        return db.count("SELECT count(*) FROM irl.audit_log WHERE action = 'auth.review_sign_in' AND actor_id = :u",
                Db.p("u", UUID.fromString(userId)));
    }

    @Test
    void theReviewerSignsInWithTheStaticCodeAndNoMailIsSent() throws Exception {
        assertEquals(204, start("  Store-Review@Test.invalid ").status());
        Result mailed = call(MockMvcRequestBuilders.get("/v1/dev/last-email-code").param("email", REVIEW_EMAIL), null, null);
        assertEquals(404, mailed.status(), "nothing may be sent to the review address: " + mailed.body());
        assertEquals(0, db.count("SELECT count(*) FROM irl.email_otps WHERE email = CAST(:e AS citext)", Db.p("e", REVIEW_EMAIL)));

        Result first = enter(REVIEW_CODE);
        assertEquals(200, first.status(), first.body());
        JsonNode auth = first.json();
        assertTrue(auth.get("isNewUser").asBoolean());
        String id = auth.at("/user/id").asText();
        Map<String, Object> row = db.one("SELECT role, adult_confirmed_at IS NOT NULL AS adult FROM irl.users WHERE id = :id",
                Db.p("id", UUID.fromString(id)), (rs, i) -> Map.<String, Object>of("role", rs.getString(1), "adult", rs.getBoolean(2))).orElseThrow();
        assertEquals("user", row.get("role"));
        assertEquals(true, row.get("adult"));
        assertEquals(1, audits(id));
        assertEquals(200, call(MockMvcRequestBuilders.get("/v1/me"), userOf(auth), null).status());

        Result again = enter(REVIEW_CODE);
        assertEquals(200, again.status(), again.body());
        assertFalse(again.json().get("isNewUser").asBoolean());
        assertEquals(id, again.json().at("/user/id").asText());
        assertEquals(2, audits(id), "every successful use is recorded");
    }

    @Test
    void theStaticCodeWorksForNoOtherAddress() throws Exception {
        String email = uniqueEmail("not-the-reviewer");
        assertEquals(204, start(email).status());
        String mailed = lastCode(email);
        if (!mailed.equals(REVIEW_CODE)) {
            Result result = verify(email, REVIEW_CODE, true, null);
            assertEquals(400, result.status(), result.body());
        }
    }

    @Test
    void tenWrongCodesLockTheAddressSoEvenTheRightOneIsRefused() throws Exception {
        for (int i = 0; i < 9; i++) assertEquals(400, enter("000000").status());
        assertEquals(200, enter(REVIEW_CODE).status(), "nine failures do not lock");
        assertEquals(400, enter("000000").status(), "the tenth failure within the hour");
        Result locked = enter(REVIEW_CODE);
        assertEquals(400, locked.status(), locked.body());
        assertTrue(locked.json().at("/error/fields/code").isTextual(), "the answer is the same as for any wrong code: " + locked.body());
    }

    @Test
    void aStaffAccountCanNeverBeEnteredWithTheStaticCode() throws Exception {
        for (String role : new String[]{"moderator", "admin"}) {
            freeTheReviewAddress();
            TestUser staff = newUser("staff", role);
            db.update("UPDATE irl.users SET email = CAST(:e AS citext) WHERE id = :id", Db.p("e", REVIEW_EMAIL, "id", staff.id()));
            Result refused = enter(REVIEW_CODE);
            assertEquals(403, refused.status(), role + ": " + refused.body());
            assertEquals(0, db.count("SELECT count(*) FROM irl.refresh_tokens WHERE user_id = :id", Db.p("id", staff.id())));
            assertEquals(0, db.count("SELECT count(*) FROM irl.auth_identities WHERE user_id = :id", Db.p("id", staff.id())));
            assertEquals(0, audits(staff.id().toString()));
        }
    }

    @Test
    void theLockEndsAfterAnHourAndOldFailuresAreForgotten() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-28T10:00:00Z"));
        IrlProperties properties = new Binder(new MapConfigurationPropertySource(Map.of("irl.review.email", " Reviewer@Example.com ",
                "irl.review.code", "135790"))).bind("irl", IrlProperties.class).get();
        ReviewAccess access = new ReviewAccess(properties, clock);
        assertTrue(access.covers("reviewer@example.com"));
        assertFalse(access.covers("someone@example.com"));

        for (int i = 0; i < 9; i++) assertFalse(access.accept("000000"));
        clock.advance(Duration.ofMinutes(61));
        assertFalse(access.accept("000000"), "a new window: this is failure one, not ten");
        assertTrue(access.accept("135790"));

        for (int i = 0; i < 9; i++) access.accept("000000");
        assertFalse(access.accept("135790"), "locked");
        clock.advance(Duration.ofMinutes(59));
        assertFalse(access.accept("135790"), "still locked");
        clock.advance(Duration.ofMinutes(1));
        assertTrue(access.accept("135790"), "the hour is over");
    }
}
