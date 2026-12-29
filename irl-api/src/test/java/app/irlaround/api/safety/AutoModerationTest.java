package app.irlaround.api.safety;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.testing.IrlIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

@TestPropertySource(properties = {"irl.moderation.auto-publish=true", "irl.admin-emails=owner@irl.test"})
class AutoModerationTest extends IrlIntegrationTest {

    private UUID createCommunity(TestUser owner) throws Exception {
        String city = db.value("SELECT id::text FROM irl.cities WHERE slug = 'blr'", Db.p(), String.class);
        Result created = post("/v1/communities", owner, Map.of("name", "Runners " + UUID.randomUUID().toString().substring(0, 8), "cityId", city));
        assertEquals(201, created.status(), created.body());
        return UUID.fromString(created.json().get("id").asText());
    }

    private String status(UUID community) {
        return db.value("SELECT status FROM irl.communities WHERE id = :id", Db.p("id", community), String.class);
    }

    private TestUser established(String name) {
        TestUser user = newUser(name);
        db.update("UPDATE irl.users SET created_at = now() - interval '3 days' WHERE id = :id", Db.p("id", user.id()));
        return user;
    }

    @Test
    void membersContentGoesLiveAtOnceUntilSomethingOfTheirsIsTakenDown() throws Exception {
        TestUser owner = newUser("owner");
        UUID first = createCommunity(owner);
        assertEquals("active", status(first));
        db.update("INSERT INTO irl.moderation_actions (action, target_type, target_id) VALUES ('remove', 'community', :id)", Db.p("id", first.toString()));
        db.update("UPDATE irl.communities SET status = 'removed' WHERE id = :id", Db.p("id", first));
        assertEquals("pending_review", status(createCommunity(owner)), "a recently sanctioned account waits for review");
    }

    @Test
    void severalEstablishedReportersHideAnItemAndTellTheOwnerAndAdmins() throws Exception {
        TestUser owner = newUser("owner");
        TestUser admin = newUser("boss", "admin");
        UUID community = createCommunity(owner);
        Map<String, Object> report = Map.of("targetType", "community", "targetId", community.toString(), "reason", "spam");
        for (int i = 0; i < 3; i++) assertEquals(204, post("/v1/reports", newUser("fresh"), report).status());
        assertEquals("active", status(community), "brand new accounts do not count");
        post("/v1/reports", established("one"), report);
        post("/v1/reports", established("two"), report);
        assertEquals("active", status(community));
        post("/v1/reports", established("three"), report);
        assertEquals("hidden", status(community));
        for (TestUser told : new TestUser[]{owner, admin})
            assertEquals(1, db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'moderation'", Db.p("u", told.id())));
    }

    @Test
    void theOwnersAddressBecomesAdminOnSignIn() throws Exception {
        assertEquals(204, post("/v1/auth/email/start", null, Map.of("email", "owner@irl.test")).status());
        String code = get("/v1/dev/last-email-code?email=owner@irl.test", null).json().get("code").asText();
        Result signedIn = post("/v1/auth/email/verify", null, Map.of("email", "owner@irl.test", "code", code, "adultConfirmed", true));
        assertEquals(200, signedIn.status(), signedIn.body());
        JsonNode user = signedIn.json().get("user");
        assertNotNull(user);
        assertEquals("admin", db.value("SELECT role FROM irl.users WHERE email = 'owner@irl.test'", Db.p(), String.class));
    }
}
