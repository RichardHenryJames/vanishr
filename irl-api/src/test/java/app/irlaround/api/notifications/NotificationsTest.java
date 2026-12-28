package app.irlaround.api.notifications;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.social.SocialTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class NotificationsTest extends SocialTest {
    @Autowired NotificationsMaintenance maintenance;

    private UUID insert(TestUser user, String type, String title, UUID actor, String target, Instant at, boolean read) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.notifications (id, user_id, type, title, actor_id, target, created_at, read_at) VALUES (:id, :u, :t, :title, :a, cast(:target AS jsonb), :at, :read)",
                Db.p("id", id, "u", user.id(), "t", type, "title", title, "a", actor, "target", target, "at", at, "read", read ? at : null));
        return id;
    }

    @Test
    void listsNewestFirstWithUnreadFilterAndHeaders() throws Exception {
        var ana = newUser("ana");
        var actor = newUser("actor");
        Instant base = Instant.now().minus(1, ChronoUnit.HOURS);
        insert(ana, "follow", "old read", actor.id(), "{}", base, true);
        insert(ana, "follow", "middle", actor.id(), "{}", base.plusSeconds(60), false);
        insert(ana, "system", "newest", null, "{}", base.plusSeconds(120), false);

        var all = get("/v1/notifications", ana);
        assertEquals("2", all.header("X-Unread-Count"));
        JsonNode items = all.json().get("items");
        assertEquals(3, items.size());
        assertEquals("newest", items.get(0).get("title").asText());
        assertTrue(items.get(0).get("actor").isNull());
        assertEquals(actor.id().toString(), items.get(1).at("/actor/id").asText());
        assertTrue(items.get(2).hasNonNull("readAt"));
        assertEquals("none", items.get(0).at("/target/kind").asText());

        var unread = get("/v1/notifications?unread=true", ana).json().get("items");
        assertEquals(2, unread.size());
        assertEquals(2, ok(get("/v1/notifications/unread-count", ana)).get("count").asInt());
        expectError(401, "unauthorized", get("/v1/notifications", null));
        assertEquals(0, ok(get("/v1/notifications", newUser("empty"))).get("items").size());
    }

    @Test
    void paginatesWithKeysets() throws Exception {
        var ana = newUser("ana");
        Instant base = Instant.now().minus(2, ChronoUnit.HOURS);
        for (int i = 0; i < 5; i++) insert(ana, "system", "n" + i, null, "{}", base.plusSeconds(i * 10), false);
        JsonNode first = ok(get("/v1/notifications?limit=2", ana));
        assertEquals("n4", first.at("/items/0/title").asText());
        assertEquals("n3", first.at("/items/1/title").asText());
        JsonNode second = ok(get("/v1/notifications?limit=2&cursor=" + first.get("nextCursor").asText(), ana));
        assertEquals("n2", second.at("/items/0/title").asText());
        JsonNode third = ok(get("/v1/notifications?limit=2&cursor=" + second.get("nextCursor").asText(), ana));
        assertEquals(1, third.get("items").size());
        assertTrue(third.get("nextCursor").isNull());
        expectError(400, "validation_failed", get("/v1/notifications?cursor=nope", ana));
    }

    @Test
    void marksReadByIdOrAllAndOnlyForTheOwner() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        UUID a = insert(ana, "system", "a", null, "{}", Instant.now().minusSeconds(30), false);
        insert(ana, "system", "b", null, "{}", Instant.now().minusSeconds(20), false);
        UUID other = insert(ben, "system", "mine", null, "{}", Instant.now().minusSeconds(20), false);

        expect(204, post("/v1/notifications/read", ana, m("ids", java.util.List.of(a, other))));
        assertEquals(1, ok(get("/v1/notifications/unread-count", ana)).get("count").asInt());
        assertEquals(1, ok(get("/v1/notifications/unread-count", ben)).get("count").asInt(), "other people's notifications are untouched");
        expect(204, post("/v1/notifications/read", ana, m("all", true)));
        assertEquals(0, ok(get("/v1/notifications/unread-count", ana)).get("count").asInt());
        assertEquals("0", get("/v1/notifications", ana).header("X-Unread-Count"));
        expectError(400, "validation_failed", post("/v1/notifications/read", ana, m()));
        expectError(400, "validation_failed", post("/v1/notifications/read", ana, m("ids", java.util.stream.IntStream.range(0, 101).mapToObj(i -> UUID.randomUUID()).toList())));
        expectError(401, "unauthorized", post("/v1/notifications/read", null, m("all", true)));
    }

    @Test
    void resolvesTargetsToTheirRoutes() throws Exception {
        var ana = newUser("ana");
        var friend = newUser("friend");
        UUID event = insertEvent("Sunrise run", Instant.now().plus(2, ChronoUnit.DAYS));
        UUID venue = insertVenue("Toit");
        UUID community = db.value("INSERT INTO irl.communities (city_id, slug, name, owner_id) VALUES (:c, 'trek-club', 'Trek Club', :o) RETURNING id",
                Db.p("c", cityId("blr"), "o", ana.id()), UUID.class);
        Instant now = Instant.now().minusSeconds(100);
        insert(ana, "event_changed", "event", null, "{\"kind\":\"event\",\"id\":\"" + event + "\"}", now, false);
        insert(ana, "going_friend", "venue", null, "{\"kind\":\"venue\",\"id\":\"" + venue + "\"}", now.plusSeconds(1), false);
        insert(ana, "community_update", "community", null, "{\"kind\":\"community\",\"id\":\"" + community + "\"}", now.plusSeconds(2), false);
        insert(ana, "follow", "user", friend.id(), "{\"kind\":\"user\",\"id\":\"" + friend.id() + "\"}", now.plusSeconds(3), false);
        insert(ana, "message", "conversation", null, "{\"kind\":\"conversation\",\"id\":\"" + UUID.randomUUID() + "\"}", now.plusSeconds(4), false);
        insert(ana, "system", "odd", null, "{\"kind\":\"spaceship\",\"id\":\"1\"}", now.plusSeconds(5), false);
        JsonNode items = ok(get("/v1/notifications", ana)).get("items");
        assertEquals("none", items.get(0).at("/target/kind").asText());
        assertEquals("conversation", items.get(1).at("/target/kind").asText());
        assertEquals(friend.username(), items.get(2).at("/target/username").asText());
        assertEquals("trek-club", items.get(3).at("/target/slug").asText());
        assertEquals("blr", items.get(3).at("/target/citySlug").asText());
        assertEquals("blr", items.get(4).at("/target/citySlug").asText());
        assertTrue(items.get(4).at("/target/slug").asText().startsWith("toit-"));
        assertEquals("blr", items.get(5).at("/target/citySlug").asText());
        assertTrue(items.get(5).at("/target/slug").asText().startsWith("sunrise-run-"));
    }

    @Test
    void notificationsFromBlockedPeopleAreHiddenAndNotCounted() throws Exception {
        var ana = newUser("ana");
        var pest = newUser("pest");
        var other = newUser("other");
        insert(ana, "follow", "from pest", pest.id(), "{}", Instant.now().minusSeconds(10), false);
        insert(ana, "follow", "from other", other.id(), "{}", Instant.now().minusSeconds(5), false);
        assertEquals(2, ok(get("/v1/notifications", ana)).get("items").size());
        blockDirect(pest, ana);
        JsonNode items = ok(get("/v1/notifications", ana)).get("items");
        assertEquals(1, items.size());
        assertEquals("from other", items.get(0).get("title").asText());
        assertEquals(1, ok(get("/v1/notifications/unread-count", ana)).get("count").asInt());
    }

    @Test
    void purgeRemovesOnlyNotificationsOlderThanNinetyDays() {
        var ana = newUser("ana");
        UUID old = insert(ana, "system", "old", null, "{}", Instant.now().minus(120, ChronoUnit.DAYS), true);
        UUID edge = insert(ana, "system", "recent", null, "{}", Instant.now().minus(80, ChronoUnit.DAYS), true);
        int removed = maintenance.purge();
        assertTrue(removed >= 1);
        assertFalse(db.exists("SELECT 1 FROM irl.notifications WHERE id = :id", Db.p("id", old)));
        assertTrue(db.exists("SELECT 1 FROM irl.notifications WHERE id = :id", Db.p("id", edge)));
    }

    @Test
    void followNotificationsAreDeduplicatedAndPushesHonourPreferences() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        var cy = newUser("cy");
        String token = pushToken(ben);
        ok(put("/v1/users/" + ben.id() + "/follow", ana, null));
        assertEquals(1, awaitPushes(token, 1).size());

        setPreference(ben, "follows", false);
        ok(put("/v1/users/" + ben.id() + "/follow", cy, null));
        assertEquals(1, notificationCount(ben, "follow") - 1, "the in-app row is still written");
        Thread.sleep(400);
        assertEquals(1, push.forToken(token).size(), "no push once the preference is off");

        delete("/v1/users/" + ben.id() + "/follow", ana);
        ok(put("/v1/users/" + ben.id() + "/follow", ana, null));
        assertEquals(2, notificationCount(ben, "follow"), "a repeated follow by the same person is deduplicated");
    }
}
