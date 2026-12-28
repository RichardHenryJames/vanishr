package app.irlaround.api.social;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.testing.IrlIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.awaitility.Awaitility;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Base for the social stream's tests: test doubles for discovery and push, background jobs off, and small data helpers. */
@Import(SocialTestConfig.class)
public abstract class SocialTest extends IrlIntegrationTest {
    @DynamicPropertySource
    static void socialProperties(DynamicPropertyRegistry registry) {
        registry.add("irl.social.jobs.enabled", () -> "false");
    }

    @Autowired protected SocialTestConfig.RecordingPush push;

    /** Builds a request body from alternating keys and values (null values allowed). */
    protected static Map<String, Object> m(Object... pairs) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) map.put((String) pairs[i], pairs[i + 1]);
        return map;
    }

    protected JsonNode ok(Result result) {
        assertTrue(result.status() >= 200 && result.status() < 300, "expected success but got " + result.status() + ": " + result.body());
        return result.json();
    }

    protected void expect(int status, Result result) {
        assertEquals(status, result.status(), result.body());
    }

    protected void expectError(int status, String code, Result result) {
        assertEquals(status, result.status(), result.body());
        assertEquals(code, result.json().at("/error/code").asText(), result.body());
    }

    protected UUID cityId(String slug) {
        return db.value("SELECT id FROM irl.cities WHERE slug = :s", Db.p("s", slug), UUID.class);
    }

    protected UUID insertEvent(String title, Instant startsAt) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.events (id, city_id, slug, title, primary_category_id, starts_at, status, visibility, confidence, published_at) "
                        + "VALUES (:id, :city, :slug, :title, 'music-concerts', :starts, 'published', 'public', 'confirmed', now())",
                Db.p("id", id, "city", cityId("blr"), "slug", Text.slug(title, 40) + "-" + Text.random("abcdefghjkmnpqrstuvwxyz23456789", 6),
                        "title", title, "starts", startsAt));
        return id;
    }

    protected UUID insertVenue(String name) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.venues (id, city_id, slug, name, location) VALUES (:id, :city, :slug, :name, "
                        + "ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326)::geography)",
                Db.p("id", id, "city", cityId("blr"), "slug", Text.slug(name, 40) + "-" + Text.random("abcdefghjkmnpqrstuvwxyz23456789", 6), "name", name));
        return id;
    }

    protected void setProfile(TestUser user, String visibility, String activity, boolean showAttended) {
        db.update("INSERT INTO irl.user_profiles (user_id, visibility, activity_visibility, show_attended, bio) VALUES (:u, :v, :a, :s, 'About me') "
                        + "ON CONFLICT (user_id) DO UPDATE SET visibility = :v, activity_visibility = :a, show_attended = :s, bio = 'About me'",
                Db.p("u", user.id(), "v", visibility, "a", activity, "s", showAttended));
    }

    protected void setVisibility(TestUser user, String visibility) {
        setProfile(user, visibility, "followers", false);
    }

    /** Creates an accepted follow directly, bypassing the API and its notifications. */
    protected void followDirect(TestUser follower, TestUser followee) {
        db.update("INSERT INTO irl.follows (follower_id, followee_id, status) VALUES (:a, :b, 'accepted') ON CONFLICT DO NOTHING",
                Db.p("a", follower.id(), "b", followee.id()));
    }

    protected void blockDirect(TestUser blocker, TestUser blocked) {
        db.update("INSERT INTO irl.blocks (blocker_id, blocked_id) VALUES (:a, :b) ON CONFLICT DO NOTHING", Db.p("a", blocker.id(), "b", blocked.id()));
    }

    protected void attend(TestUser user, UUID event, String status) {
        db.update("INSERT INTO irl.event_attendees (event_id, user_id, status) VALUES (:e, :u, :s) ON CONFLICT (event_id, user_id) DO UPDATE SET status = :s",
                Db.p("e", event, "u", user.id(), "s", status));
    }

    protected String pushToken(TestUser user) {
        String token = "tok-" + UUID.randomUUID();
        db.update("INSERT INTO irl.push_tokens (user_id, platform, token) VALUES (:u, 'android', :t)", Db.p("u", user.id(), "t", token));
        return token;
    }

    protected List<SocialTestConfig.RecordingPush.Sent> awaitPushes(String token, int count) {
        Awaitility.await().atMost(Duration.ofSeconds(5)).until(() -> push.forToken(token).size() >= count);
        return push.forToken(token);
    }

    protected long notificationCount(TestUser user, String type) {
        return db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = :t", Db.p("u", user.id(), "t", type));
    }

    protected void setPreference(TestUser user, String key, boolean value) {
        db.update("INSERT INTO irl.user_preferences (user_id, notifications) VALUES (:u, jsonb_build_object(cast(:k AS text), cast(:v AS boolean))) "
                        + "ON CONFLICT (user_id) DO UPDATE SET notifications = irl.user_preferences.notifications || jsonb_build_object(cast(:k AS text), cast(:v AS boolean))",
                Db.p("u", user.id(), "k", key, "v", value));
    }

    protected TestUser staff() {
        return newUser("staff", "moderator");
    }
}
