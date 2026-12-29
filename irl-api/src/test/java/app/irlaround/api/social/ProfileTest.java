package app.irlaround.api.social;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProfileTest extends SocialTest {
    @Test
    void visibilityMatrixForDetailsAndRestriction() throws Exception {
        for (String visibility : List.of("public", "followers", "private")) {
            var owner = newUser("owner");
            var follower = newUser("follower");
            var stranger = newUser("stranger");
            var blocker = newUser("blocker");
            var blocked = newUser("blocked");
            setVisibility(owner, visibility);
            followDirect(follower, owner);
            blockDirect(blocker, owner);
            blockDirect(owner, blocked);
            String path = "/v1/users/" + owner.id();
            boolean open = visibility.equals("public");

            JsonNode anonymous = ok(get(path, null));
            JsonNode asStranger = ok(get(path, stranger));
            JsonNode asFollower = ok(get(path, follower));
            JsonNode asSelf = ok(get(path, owner));
            assertEquals(!open, anonymous.get("restricted").asBoolean(), visibility + " anonymous");
            assertEquals(!open, asStranger.get("restricted").asBoolean(), visibility + " stranger");
            assertFalse(asFollower.get("restricted").asBoolean(), visibility + " follower");
            assertFalse(asSelf.get("restricted").asBoolean(), visibility + " self");
            assertEquals(open, anonymous.hasNonNull("bio"), visibility + " anonymous sees the bio only on public profiles");
            assertTrue(asFollower.hasNonNull("bio"));
            assertTrue(asSelf.hasNonNull("bio"));
            if (!open) {
                assertEquals(0, anonymous.get("interests").size());
                assertEquals(0, anonymous.get("communities").size());
                assertEquals(0, anonymous.get("upcoming").size());
                assertTrue(anonymous.get("attended").isNull());
            }
            assertEquals(owner.username(), asStranger.get("username").asText(), "the name stays visible so people can ask to follow");
            expectError(404, "not_found", get(path, blocker));
            expectError(404, "not_found", get(path, blocked));
            assertTrue(asSelf.at("/relationship/isSelf").asBoolean());
            for (JsonNode body : List.of(anonymous, asStranger, asFollower, asSelf)) {
                assertFalse(body.toString().contains("@test.invalid"), "email addresses are never returned");
                assertFalse(body.has("email"));
            }
        }
    }

    @Test
    void relationshipFollowCountsAndLookupByUsername() throws Exception {
        var ana = newUser("Ana");
        var ben = newUser("Ben");
        followDirect(ana, ben);
        followDirect(ben, ana);
        db.update("INSERT INTO irl.user_interests (user_id, interest_id) VALUES (:u, 'live-music')", Db.p("u", ben.id()));
        JsonNode profile = ok(get("/v1/users/" + ben.username().toUpperCase(), ana));
        assertEquals(ben.id().toString(), profile.get("id").asText());
        assertEquals("accepted", profile.at("/relationship/following").asText());
        assertTrue(profile.at("/relationship/followedBy").asBoolean());
        assertFalse(profile.at("/relationship/blocked").asBoolean());
        assertEquals(1, profile.at("/counts/followers").asInt());
        assertEquals(1, profile.at("/counts/following").asInt());
        assertEquals("live-music", profile.at("/interests/0/id").asText());
        assertEquals("Live music", profile.at("/interests/0/names/en").asText());
        assertEquals("none", ok(get("/v1/users/" + ben.id(), newUser("cy"))).at("/relationship/following").asText());
        assertEquals("none", ok(get("/v1/users/" + ben.id(), null)).at("/relationship/following").asText());
    }

    @Test
    void deletedSuspendedAndUnknownUsersAre404() throws Exception {
        var gone = newUser("gone");
        var banned = newUser("banned");
        db.update("UPDATE irl.users SET status = 'deleted' WHERE id = :id", Db.p("id", gone.id()));
        db.update("UPDATE irl.users SET status = 'suspended' WHERE id = :id", Db.p("id", banned.id()));
        expectError(404, "not_found", get("/v1/users/" + gone.id(), null));
        expectError(404, "not_found", get("/v1/users/" + banned.username(), null));
        expectError(404, "not_found", get("/v1/users/nobody-" + UUID.randomUUID().toString().substring(0, 8), null));
        expectError(404, "not_found", get("/v1/users/" + UUID.randomUUID(), null));
    }

    @Test
    void upcomingEventsFollowTheActivityVisibility() throws Exception {
        var owner = newUser("owner");
        var follower = newUser("follower");
        var stranger = newUser("stranger");
        var fan = newUser("fan");
        followDirect(follower, owner);
        followDirect(owner, follower);
        followDirect(fan, owner);
        UUID soon = insertEvent("Rooftop jam", Instant.now().plus(Duration.ofDays(3)));
        attend(owner, soon, "going");
        for (var level : List.of("public", "followers", "private")) {
            setProfile(owner, "public", level, false);
            int expectedStranger = level.equals("public") ? 1 : 0;
            int expectedFriend = level.equals("private") ? 0 : 1;
            assertEquals(expectedStranger, ok(get("/v1/users/" + owner.id(), stranger)).get("upcoming").size(), level + " stranger");
            assertEquals(expectedStranger, ok(get("/v1/users/" + owner.id(), fan)).get("upcoming").size(), level + " follower not followed back");
            assertEquals(expectedFriend, ok(get("/v1/users/" + owner.id(), follower)).get("upcoming").size(), level + " friend");
            assertEquals(1, ok(get("/v1/users/" + owner.id(), owner)).get("upcoming").size(), level + " self");
        }
        setProfile(owner, "public", "public", false);
        assertEquals("Rooftop jam", ok(get("/v1/users/" + owner.id(), null)).at("/upcoming/0/title").asText());
    }

    @Test
    void attendedNeedsTheOwnersOptInAndActivityVisibility() throws Exception {
        var owner = newUser("owner");
        var follower = newUser("follower");
        var stranger = newUser("stranger");
        followDirect(follower, owner);
        followDirect(owner, follower);
        UUID past = insertEvent("Last month's gig", Instant.now().minus(Duration.ofDays(20)));
        attend(owner, past, "going");

        setProfile(owner, "public", "followers", false);
        assertTrue(ok(get("/v1/users/" + owner.id(), follower)).get("attended").isNull(), "no opt-in, no list");
        assertTrue(ok(get("/v1/users/" + owner.id(), owner)).get("attended").isNull());

        setProfile(owner, "public", "followers", true);
        assertEquals(1, ok(get("/v1/users/" + owner.id(), follower)).get("attended").size());
        assertTrue(ok(get("/v1/users/" + owner.id(), stranger)).get("attended").isNull());
        assertTrue(ok(get("/v1/users/" + owner.id(), null)).get("attended").isNull());

        setProfile(owner, "public", "public", true);
        assertEquals(1, ok(get("/v1/users/" + owner.id(), stranger)).get("attended").size());

        setProfile(owner, "public", "private", true);
        assertTrue(ok(get("/v1/users/" + owner.id(), follower)).get("attended").isNull());
        assertEquals(1, ok(get("/v1/users/" + owner.id(), owner)).get("attended").size());
    }

    @Test
    void anonymousProfilesAreCacheableWithAnEtagAndPersonalisedOnesAreNot() throws Exception {
        var owner = newUser("owner");
        var viewer = newUser("viewer");
        String path = "/v1/users/" + owner.id();
        var first = get(path, null);
        assertEquals(200, first.status());
        assertTrue(first.header("Cache-Control").contains("public"));
        String etag = first.header("ETag");
        assertNotNull(etag);
        var again = call(MockMvcRequestBuilders.get(path).header("If-None-Match", etag), null, null);
        assertEquals(304, again.status());
        assertTrue(get(path, viewer).header("Cache-Control").contains("no-store"));
        assertTrue(first.raw().getHeaders("Vary").stream().anyMatch(v -> v.contains("Authorization")));
    }
}
