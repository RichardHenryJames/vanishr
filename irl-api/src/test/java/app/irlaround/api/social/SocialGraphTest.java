package app.irlaround.api.social;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SocialGraphTest extends SocialTest {
    @Test
    void followingAPublicProfileIsAcceptedNotifiesOnceAndIsIdempotent() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        assertEquals("accepted", ok(put("/v1/users/" + ben.id() + "/follow", ana, null)).get("following").asText());
        assertEquals("accepted", ok(put("/v1/users/" + ben.id() + "/follow", ana, null)).get("following").asText());
        assertEquals(1, notificationCount(ben, "follow"));
        expect(204, delete("/v1/users/" + ben.id() + "/follow", ana));
        expect(204, delete("/v1/users/" + ben.id() + "/follow", ana));
        put("/v1/users/" + ben.id() + "/follow", ana, null);
        assertEquals(1, notificationCount(ben, "follow"), "following again after an unfollow must not notify twice");
        assertEquals(1, ok(get("/v1/users/" + ben.id() + "/followers", null)).get("items").size());
    }

    @Test
    void followingAPrivateProfileCreatesAPendingRequestThatTheOwnerCanAcceptOrDecline() throws Exception {
        var owner = newUser("owner");
        var ana = newUser("ana");
        var ben = newUser("ben");
        setVisibility(owner, "private");
        assertEquals("pending", ok(put("/v1/users/" + owner.id() + "/follow", ana, null)).get("following").asText());
        put("/v1/users/" + owner.id() + "/follow", ana, null);
        put("/v1/users/" + owner.id() + "/follow", ben, null);
        assertEquals(2, notificationCount(owner, "follow_request"));
        assertEquals(0, notificationCount(owner, "follow"));

        JsonNode requests = ok(get("/v1/me/follow-requests", owner));
        assertEquals(2, requests.size());
        expect(204, post("/v1/me/follow-requests/" + ana.id() + "/accept", owner, null));
        expect(204, post("/v1/me/follow-requests/" + ben.id() + "/decline", owner, null));
        assertEquals(0, ok(get("/v1/me/follow-requests", owner)).size());
        expect(404, post("/v1/me/follow-requests/" + ana.id() + "/accept", owner, null));
        assertEquals("accepted", ok(get("/v1/users/" + owner.id(), ana)).at("/relationship/following").asText());
        assertEquals("none", ok(get("/v1/users/" + owner.id(), ben)).at("/relationship/following").asText());
        assertEquals(1, notificationCount(ana, "follow"), "the requester hears that the request was accepted");
    }

    @Test
    void followValidation() throws Exception {
        var ana = newUser("ana");
        expectError(400, "validation_failed", put("/v1/users/" + ana.id() + "/follow", ana, null));
        expectError(404, "not_found", put("/v1/users/" + UUID.randomUUID() + "/follow", ana, null));
        expectError(401, "unauthorized", put("/v1/users/" + ana.id() + "/follow", null, null));
        var ghost = newUser("ghost");
        db.update("UPDATE irl.users SET status = 'suspended' WHERE id = :id", Db.p("id", ghost.id()));
        expectError(404, "not_found", put("/v1/users/" + ghost.id() + "/follow", ana, null));
    }

    @Test
    void blockedPairsCannotFollowEitherWay() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        blockDirect(ben, ana);
        expectError(403, "blocked", put("/v1/users/" + ben.id() + "/follow", ana, null));
        expectError(403, "blocked", put("/v1/users/" + ana.id() + "/follow", ben, null));
    }

    @Test
    void blockingRemovesFollowsBothWaysAndHidesTheProfile() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        followDirect(ana, ben);
        followDirect(ben, ana);
        expect(204, put("/v1/users/" + ben.id() + "/block", ana, null));
        expect(204, put("/v1/users/" + ben.id() + "/block", ana, null));
        assertEquals(0, db.count("SELECT count(*) FROM irl.follows WHERE follower_id IN (:a, :b) AND followee_id IN (:a, :b)", Db.p("a", ana.id(), "b", ben.id())));
        expectError(404, "not_found", get("/v1/users/" + ana.id(), ben));
        expectError(404, "not_found", get("/v1/users/" + ben.id(), ana));
        JsonNode blocks = ok(get("/v1/me/blocks", ana));
        assertEquals(1, blocks.size());
        assertEquals(ben.id().toString(), blocks.get(0).get("id").asText());
        assertEquals(0, ok(get("/v1/me/blocks", ben)).size(), "the blocked person is not told");
        expect(204, delete("/v1/users/" + ben.id() + "/block", ana));
        expect(204, delete("/v1/users/" + ben.id() + "/block", ana));
        assertEquals(0, ok(get("/v1/me/blocks", ana)).size());
        ok(get("/v1/users/" + ben.id(), ana));
    }

    @Test
    void blockingValidation() throws Exception {
        var ana = newUser("ana");
        expectError(400, "validation_failed", put("/v1/users/" + ana.id() + "/block", ana, null));
        expectError(404, "not_found", put("/v1/users/" + UUID.randomUUID() + "/block", ana, null));
        expectError(401, "unauthorized", get("/v1/me/blocks", null));
    }

    @Test
    void blockingRevokesPendingInvitationsBetweenThePair() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        UUID plan = db.value("INSERT INTO irl.squad_plans (creator_id, title, share_token) VALUES (:u, 'Trek', :t) RETURNING id",
                Db.p("u", ana.id(), "t", "t-" + UUID.randomUUID()), UUID.class);
        db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id, role) VALUES (:p, :u, 'host')", Db.p("p", plan, "u", ana.id()));
        db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id, status) VALUES (:p, :u, 'invited')", Db.p("p", plan, "u", ben.id()));
        db.update("INSERT INTO irl.invitations (kind, inviter_id, invitee_id, plan_id) VALUES ('plan', :a, :b, :p)", Db.p("a", ana.id(), "b", ben.id(), "p", plan));
        put("/v1/users/" + ana.id() + "/block", ben, null);
        assertEquals(0, db.count("SELECT count(*) FROM irl.invitations WHERE status = 'pending' AND plan_id = :p", Db.p("p", plan)));
        assertEquals(0, db.count("SELECT count(*) FROM irl.squad_plan_members WHERE plan_id = :p AND user_id = :u", Db.p("p", plan, "u", ben.id())));
    }

    @Test
    void followerAndFollowingListsPaginateWithKeysetsAndExcludeBlockedPeople() throws Exception {
        var star = newUser("star");
        List<TestUser> fans = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            var fan = newUser("fan" + i);
            fans.add(fan);
            ok(put("/v1/users/" + star.id() + "/follow", fan, null));
            Thread.sleep(5);
        }
        var viewer = newUser("viewer");
        blockDirect(viewer, fans.get(2));

        Set<String> seen = new HashSet<>();
        String cursor = null;
        int pages = 0;
        do {
            JsonNode page = ok(get("/v1/users/" + star.id() + "/followers?limit=2" + (cursor == null ? "" : "&cursor=" + cursor), viewer));
            assertTrue(page.get("items").size() <= 2);
            page.get("items").forEach(u -> assertTrue(seen.add(u.get("id").asText()), "no duplicates across pages"));
            cursor = page.get("nextCursor").isNull() ? null : page.get("nextCursor").asText();
            pages++;
        } while (cursor != null && pages < 10);
        assertEquals(4, seen.size());
        assertFalse(seen.contains(fans.get(2).id().toString()), "people the viewer blocked are excluded");
        assertEquals(2, pages);

        JsonNode newestFirst = ok(get("/v1/users/" + star.id() + "/followers", null)).get("items");
        assertEquals(fans.get(4).id().toString(), newestFirst.get(0).get("id").asText());
        JsonNode following = ok(get("/v1/users/" + fans.get(0).id() + "/following", null));
        assertEquals(star.id().toString(), following.at("/items/0/id").asText());
        expectError(400, "validation_failed", get("/v1/users/" + star.id() + "/followers?cursor=garbage", null));
    }

    @Test
    void listsHonourProfilePrivacy() throws Exception {
        var owner = newUser("owner");
        var friend = newUser("friend");
        var stranger = newUser("stranger");
        var fan = newUser("fan");
        followDirect(friend, owner);
        followDirect(fan, owner);
        for (String visibility : List.of("public", "followers", "private")) {
            setVisibility(owner, visibility);
            boolean open = visibility.equals("public");
            assertEquals(open ? 2 : 0, ok(get("/v1/users/" + owner.id() + "/followers", null)).get("items").size(), visibility + " anonymous");
            assertEquals(open ? 2 : 0, ok(get("/v1/users/" + owner.id() + "/followers", stranger)).get("items").size(), visibility + " stranger");
            assertEquals(2, ok(get("/v1/users/" + owner.id() + "/followers", friend)).get("items").size(), visibility + " follower");
            assertEquals(2, ok(get("/v1/users/" + owner.id() + "/followers", owner)).get("items").size(), visibility + " self");
        }
        blockDirect(owner, stranger);
        expectError(404, "not_found", get("/v1/users/" + owner.id() + "/followers", stranger));
        expectError(404, "not_found", get("/v1/users/" + owner.id() + "/following", stranger));
    }

    @Test
    void pendingRequestsDoNotCountAsFollowersOrGrantAccess() throws Exception {
        var owner = newUser("owner");
        var asker = newUser("asker");
        setVisibility(owner, "private");
        put("/v1/users/" + owner.id() + "/follow", asker, null);
        assertEquals(0, ok(get("/v1/users/" + owner.id() + "/followers", owner)).get("items").size());
        assertTrue(ok(get("/v1/users/" + owner.id(), asker)).get("restricted").asBoolean());
        assertEquals(0, ok(get("/v1/users/" + owner.id(), owner)).at("/counts/followers").asInt());
    }

    @Test
    void usersCannotSeeOtherPeoplesFollowRequests() throws Exception {
        var owner = newUser("owner");
        var asker = newUser("asker");
        setVisibility(owner, "private");
        put("/v1/users/" + owner.id() + "/follow", asker, null);
        assertEquals(0, ok(get("/v1/me/follow-requests", asker)).size());
        expect(404, post("/v1/me/follow-requests/" + asker.id() + "/accept", asker, null));
        expect(401, post("/v1/me/follow-requests/" + asker.id() + "/accept", null, null));
    }
}
