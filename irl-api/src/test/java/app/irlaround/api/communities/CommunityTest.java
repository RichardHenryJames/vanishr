package app.irlaround.api.communities;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import app.irlaround.api.common.Db;
import app.irlaround.api.social.SocialTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CommunityTest extends SocialTest {
    @Autowired app.irlaround.api.spi.Spi.CommunityCards communityCards;

    private JsonNode create(TestUser owner, String name, Object... extra) throws Exception {
        var body = m("name", name, "cityId", cityId("blr"));
        for (int i = 0; i < extra.length; i += 2) body.put((String) extra[i], extra[i + 1]);
        return ok(post("/v1/communities", owner, body));
    }

    /** A published community owned by a fresh user. */
    private UUID published(TestUser owner, String name, Object... extra) throws Exception {
        UUID id = UUID.fromString(create(owner, name, extra).get("id").asText());
        db.update("UPDATE irl.communities SET status = 'active' WHERE id = :id", Db.p("id", id));
        return id;
    }

    private int memberCount(UUID id) {
        return db.value("SELECT member_count FROM irl.communities WHERE id = :id", Db.p("id", id), Integer.class);
    }

    private long activeMembers(UUID id) {
        return db.count("SELECT count(*) FROM irl.community_members WHERE community_id = :id AND status = 'active'", Db.p("id", id));
    }

    // ------------------------------------------------------------------ create

    @Test
    void createValidatesInput() throws Exception {
        var ana = newUser("ana");
        UUID city = cityId("blr");
        var blank = post("/v1/communities", ana, m("name", " ", "cityId", city));
        expectError(400, "validation_failed", blank);
        assertTrue(blank.json().at("/error/fields").has("name"));
        assertTrue(post("/v1/communities", ana, m("name", "ab", "cityId", city)).json().at("/error/fields").has("name"));
        assertTrue(post("/v1/communities", ana, m("name", "x".repeat(81), "cityId", city)).json().at("/error/fields").has("name"));
        assertTrue(post("/v1/communities", ana, m("name", "Good name", "cityId", city, "visibility", "secret")).json().at("/error/fields").has("visibility"));
        assertTrue(post("/v1/communities", ana, m("name", "Good name", "cityId", city, "joinPolicy", "whenever")).json().at("/error/fields").has("joinPolicy"));
        assertTrue(post("/v1/communities", ana, m("name", "Good name")).json().at("/error/fields").has("cityId"));
        assertTrue(post("/v1/communities", ana, m("name", "Good name", "cityId", UUID.randomUUID())).json().at("/error/fields").has("cityId"));
        assertTrue(post("/v1/communities", ana, m("name", "Good name", "cityId", city, "categoryId", "no-such")).json().at("/error/fields").has("categoryId"));
        assertTrue(post("/v1/communities", ana, m("name", "Good name", "cityId", city, "coverImageId", UUID.randomUUID())).json().at("/error/fields").has("coverImageId"));
        expectError(400, "validation_failed", post("/v1/communities", ana, m("name", "Good name", "cityId", city, "surprise", 1)));
        expectError(401, "unauthorized", post("/v1/communities", null, m("name", "Good name", "cityId", city)));
        assertEquals(0, db.count("SELECT count(*) FROM irl.communities WHERE owner_id = :u", Db.p("u", ana.id())));
    }

    @Test
    void firstCommunityOfARegularUserWaitsForReviewLaterOnesPublish() throws Exception {
        var ana = newUser("ana");
        JsonNode first = create(ana, "Weekend Trekkers");
        UUID firstId = UUID.fromString(first.get("id").asText());
        assertEquals("pending_review", db.value("SELECT status FROM irl.communities WHERE id = :id", Db.p("id", firstId), String.class));
        assertEquals(1, first.get("memberCount").asInt());
        assertEquals("owner", first.at("/me/role").asText());
        assertEquals("active", first.at("/me/status").asText());
        assertTrue(first.get("canEdit").asBoolean());
        assertTrue(first.get("shareUrl").asText().endsWith("/blr/communities/" + first.get("slug").asText()));
        assertEquals("blr", first.get("citySlug").asText());
        assertEquals("confirmed", first.get("confidence").asText());

        // still pending: the next one also needs review until one has been approved
        UUID secondId = UUID.fromString(create(ana, "Board Game Nights").get("id").asText());
        assertEquals("pending_review", db.value("SELECT status FROM irl.communities WHERE id = :id", Db.p("id", secondId), String.class));
        db.update("UPDATE irl.communities SET status = 'active' WHERE id = :id", Db.p("id", firstId));
        UUID thirdId = UUID.fromString(create(ana, "Photo Walks").get("id").asText());
        assertEquals("active", db.value("SELECT status FROM irl.communities WHERE id = :id", Db.p("id", thirdId), String.class));
        expectError(409, "conflict", post("/v1/communities", ana, m("name", "One too many", "cityId", cityId("blr"))));
    }

    @Test
    void staffAndVerifiedOrganizersPublishImmediately() throws Exception {
        var admin = newUser("admin", "admin");
        UUID adminCommunity = UUID.fromString(create(admin, "Official Meetups").get("id").asText());
        assertEquals("active", db.value("SELECT status FROM irl.communities WHERE id = :id", Db.p("id", adminCommunity), String.class));

        var organizer = newUser("organizer");
        UUID org = db.value("INSERT INTO irl.organizers (owner_id, slug, name, verification_status) VALUES (:u, :s, 'Verified Org', 'verified') RETURNING id",
                Db.p("u", organizer.id(), "s", "org-" + UUID.randomUUID().toString().substring(0, 8)), UUID.class);
        db.update("INSERT INTO irl.organizer_members (organizer_id, user_id, role) VALUES (:o, :u, 'owner')", Db.p("o", org, "u", organizer.id()));
        UUID orgCommunity = UUID.fromString(create(organizer, "Org Community").get("id").asText());
        assertEquals("active", db.value("SELECT status FROM irl.communities WHERE id = :id", Db.p("id", orgCommunity), String.class));
    }

    @Test
    void createIsIdempotentWithAKeyAndRejectsQuickDuplicatesWithoutOne() throws Exception {
        var ana = newUser("ana");
        var body = m("name", "Startup Founders", "cityId", cityId("blr"));
        var first = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/v1/communities").header("Idempotency-Key", "key-12345678"), ana, body);
        var replay = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/v1/communities").header("Idempotency-Key", "key-12345678"), ana, body);
        assertEquals(201, first.status(), first.body());
        assertEquals(201, replay.status(), replay.body());
        assertEquals(first.json().get("id").asText(), replay.json().get("id").asText());
        assertEquals(1, db.count("SELECT count(*) FROM irl.communities WHERE owner_id = :u", Db.p("u", ana.id())));

        var ben = newUser("ben");
        var again = m("name", "Food Explorers", "cityId", cityId("blr"));
        assertEquals(201, post("/v1/communities", ben, again).status());
        expectError(409, "duplicate", post("/v1/communities", ben, again));
        assertEquals(1, db.count("SELECT count(*) FROM irl.communities WHERE owner_id = :u", Db.p("u", ben.id())));
    }

    // ------------------------------------------------------------------ read

    @Test
    void detailByIdAndByCitySlugWithPrivacyRules() throws Exception {
        var owner = newUser("owner");
        var member = newUser("member");
        var stranger = newUser("stranger");
        UUID open = published(owner, "Open Runners");
        UUID secret = published(owner, "Secret Society", "visibility", "private");
        ok(put("/v1/communities/" + open + "/membership", member, null));
        db.update("INSERT INTO irl.community_members (community_id, user_id) VALUES (:c, :u)", Db.p("c", secret, "u", member.id()));
        String slug = ok(get("/v1/communities/" + open, null)).get("slug").asText();

        JsonNode byId = ok(get("/v1/communities/" + open, null));
        JsonNode bySlug = ok(get("/v1/cities/blr/communities/" + slug, null));
        assertEquals(byId.get("id").asText(), bySlug.get("id").asText());
        assertEquals(owner.id().toString(), byId.at("/owner/id").asText());
        assertEquals(2, byId.get("memberCount").asInt());
        assertEquals(2, byId.get("memberSample").size());
        assertFalse(byId.get("canEdit").asBoolean());
        assertTrue(byId.get("me").isNull());
        assertTrue(byId.get("conversationId").isNull());
        assertTrue(ok(get("/v1/communities/" + open, owner)).get("canEdit").asBoolean());
        assertEquals("member", ok(get("/v1/communities/" + open, member)).at("/me/role").asText());

        expectError(404, "not_found", get("/v1/communities/" + secret, null));
        expectError(404, "not_found", get("/v1/communities/" + secret, stranger));
        expectError(404, "not_found", get("/v1/cities/blr/communities/" + ok(get("/v1/communities/" + secret, owner)).get("slug").asText(), stranger));
        assertEquals("private", ok(get("/v1/communities/" + secret, member)).get("visibility").asText());
        ok(get("/v1/communities/" + secret, staff()));
        expectError(404, "not_found", get("/v1/communities/" + UUID.randomUUID(), null));
        expectError(404, "not_found", get("/v1/cities/blr/communities/no-such-slug", null));
    }

    @Test
    void pendingCommunitiesAreVisibleOnlyToTheirOwnerAndStaff() throws Exception {
        var owner = newUser("owner");
        var stranger = newUser("stranger");
        UUID id = UUID.fromString(create(owner, "Waiting Room").get("id").asText());
        ok(get("/v1/communities/" + id, owner));
        ok(get("/v1/communities/" + id, staff()));
        assertEquals("pending_review", ok(get("/v1/communities/" + id, owner)).get("status").asText(), "the owner knows it is in review");
        expectError(404, "not_found", get("/v1/communities/" + id, stranger));
        expectError(404, "not_found", get("/v1/communities/" + id, null));
        expectError(404, "not_found", put("/v1/communities/" + id + "/membership", stranger, null));
        assertEquals(0, ok(get("/v1/communities?q=Waiting", stranger)).get("items").size());
        assertEquals(1, ok(get("/v1/me/communities", owner)).size(), "owners see their own pending community");
    }

    @Test
    void listFiltersSearchesAndPaginates() throws Exception {
        var owner = newUser("owner");
        var member = newUser("member");
        String tag = UUID.randomUUID().toString().substring(0, 6).replace("-", "x");
        UUID big = published(owner, "Zebra Hikers " + tag, "categoryId", "travel-outdoors");
        UUID small = published(owner, "Zebra Readers " + tag);
        UUID secret = published(owner, "Zebra Secret " + tag, "visibility", "private");
        ok(put("/v1/communities/" + big + "/membership", member, null));
        db.update("INSERT INTO irl.community_members (community_id, user_id) VALUES (:c, :u)", Db.p("c", secret, "u", member.id()));
        db.update("UPDATE irl.communities SET member_count = 99 WHERE id = :id", Db.p("id", small));

        JsonNode anonymous = ok(get("/v1/communities?q=zebra+" + tag, null)).get("items");
        assertEquals(2, anonymous.size(), "private communities are not listed for outsiders");
        assertEquals(small.toString(), anonymous.get(0).get("id").asText(), "most members first");
        assertEquals(3, ok(get("/v1/communities?q=Zebra+" + tag, member)).get("items").size());
        assertEquals(1, ok(get("/v1/communities?category=travel-outdoors&q=" + tag, null)).get("items").size());
        assertEquals(2, ok(get("/v1/communities?city=blr&q=" + tag, null)).get("items").size());
        assertEquals(0, ok(get("/v1/communities?city=del&q=" + tag, null)).get("items").size());
        boolean typoFound = false;
        for (JsonNode item : ok(get("/v1/communities?q=Zebra+Hikres+" + tag, null)).get("items")) typoFound |= item.get("id").asText().equals(big.toString());
        assertTrue(typoFound, "typo tolerant through trigram similarity");

        JsonNode page = ok(get("/v1/communities?q=Zebra+" + tag + "&limit=1", member));
        assertEquals(1, page.get("items").size());
        JsonNode next = ok(get("/v1/communities?q=Zebra+" + tag + "&limit=1&cursor=" + page.get("nextCursor").asText(), member));
        assertEquals(1, next.get("items").size());
        assertFalse(page.at("/items/0/id").asText().equals(next.at("/items/0/id").asText()));
        for (JsonNode item : ok(get("/v1/communities?q=Zebra+Hikers+" + tag, member)).get("items")) {
            if (item.get("id").asText().equals(big.toString())) assertEquals("member", item.at("/me/role").asText());
        }
    }

    @Test
    void blockedOwnersCommunitiesAreHiddenFromTheBlockedViewer() throws Exception {
        var owner = newUser("owner");
        var viewer = newUser("viewer");
        UUID id = published(owner, "Visible Only To Some");
        blockDirect(owner, viewer);
        expectError(404, "not_found", get("/v1/communities/" + id, viewer));
        expectError(404, "not_found", put("/v1/communities/" + id + "/membership", viewer, null));
        assertTrue(communityCards.load(List.of(id), viewer.id()).isEmpty());
        assertEquals(1, communityCards.load(List.of(id), null).size());
    }

    @Test
    void cardsSpiSkipsWhatTheViewerCannotSee() throws Exception {
        var owner = newUser("owner");
        var stranger = newUser("stranger");
        UUID open = published(owner, "Card Open");
        UUID secret = published(owner, "Card Secret", "visibility", "private");
        UUID pending = UUID.fromString(create(owner, "Card Pending").get("id").asText());
        db.update("UPDATE irl.communities SET status = 'pending_review' WHERE id = :id", Db.p("id", pending));
        var cards = communityCards.load(List.of(secret, open, pending), stranger.id());
        assertEquals(1, cards.size());
        assertEquals(open, cards.get(0).id());
        assertEquals(3, communityCards.load(List.of(secret, open, pending), owner.id()).size());
        assertEquals(secret, communityCards.load(List.of(secret, open, pending), owner.id()).get(0).id(), "keeps the requested order");
    }

    @Test
    void updateIsRestrictedToOwnersAndModerators() throws Exception {
        var owner = newUser("owner");
        var mod = newUser("mod");
        var member = newUser("member");
        UUID id = published(owner, "Editable Club");
        ok(put("/v1/communities/" + id + "/membership", mod, null));
        ok(put("/v1/communities/" + id + "/membership", member, null));
        ok(put("/v1/communities/" + id + "/members/" + mod.id(), owner, m("role", "moderator")));

        JsonNode updated = ok(patch("/v1/communities/" + id, owner, m("name", "Editable Club 2", "description", "New text", "joinPolicy", "approval", "categoryId", "comedy")));
        assertEquals("Editable Club 2", updated.get("name").asText());
        assertEquals("approval", updated.get("joinPolicy").asText());
        assertEquals("comedy", updated.at("/category/id").asText());
        assertEquals("New text", ok(patch("/v1/communities/" + id, mod, m("description", "New text"))).get("description").asText());
        assertTrue(ok(patch("/v1/communities/" + id, owner, m("description", null))).get("description").isNull());
        expectError(403, "forbidden", patch("/v1/communities/" + id, member, m("name", "Hijacked")));
        expectError(403, "forbidden", patch("/v1/communities/" + id, newUser("stranger"), m("name", "Hijacked")));
        expectError(401, "unauthorized", patch("/v1/communities/" + id, null, m("name", "Hijacked")));
        expectError(400, "validation_failed", patch("/v1/communities/" + id, owner, m("name", "x")));
        expectError(400, "validation_failed", patch("/v1/communities/" + id, owner, m("visibility", "hidden")));
        expectError(400, "validation_failed", patch("/v1/communities/" + id, owner, m("memberCount", 1000)));
        expectError(400, "validation_failed", patch("/v1/communities/" + id, owner, m("cityId", cityId("del"))));
        expectError(400, "validation_failed", patch("/v1/communities/" + id, owner, m()));
        assertEquals("Editable Club 2", db.value("SELECT name FROM irl.communities WHERE id = :id", Db.p("id", id), String.class));
    }

    // ------------------------------------------------------------------ membership

    @Test
    void openCommunitiesAreJoinedAtOnceAndCountsStayConsistent() throws Exception {
        var owner = newUser("owner");
        var ana = newUser("ana");
        UUID id = published(owner, "Open Doors");
        assertEquals("active", ok(put("/v1/communities/" + id + "/membership", ana, null)).get("status").asText());
        assertEquals("active", ok(put("/v1/communities/" + id + "/membership", ana, null)).get("status").asText());
        assertEquals(2, memberCount(id));
        expect(204, delete("/v1/communities/" + id + "/membership", ana));
        expect(204, delete("/v1/communities/" + id + "/membership", ana));
        assertEquals(1, memberCount(id));
        assertEquals(activeMembers(id), memberCount(id));
        expectError(401, "unauthorized", put("/v1/communities/" + id + "/membership", null, null));
        expectError(404, "not_found", put("/v1/communities/" + UUID.randomUUID() + "/membership", ana, null));
    }

    @Test
    void approvalCommunitiesQueueRequestsForModerators() throws Exception {
        var owner = newUser("owner");
        var mod = newUser("mod");
        var ana = newUser("ana");
        var outsider = newUser("outsider");
        UUID id = published(owner, "By Invitation", "joinPolicy", "approval");
        db.update("INSERT INTO irl.community_members (community_id, user_id, role) VALUES (:c, :u, 'moderator')", Db.p("c", id, "u", mod.id()));
        db.update("UPDATE irl.communities SET member_count = 2 WHERE id = :id", Db.p("id", id));

        assertEquals("pending", ok(put("/v1/communities/" + id + "/membership", ana, null)).get("status").asText());
        assertEquals("pending", ok(put("/v1/communities/" + id + "/membership", ana, null)).get("status").asText());
        assertEquals(2, memberCount(id), "pending members are not counted");
        assertEquals(1, notificationCount(owner, "community_join_request"));
        assertEquals(1, notificationCount(mod, "community_join_request"));
        assertEquals("pending", ok(get("/v1/communities/" + id, ana)).at("/me/status").asText());
        assertTrue(ok(get("/v1/communities/" + id, ana)).get("status").isNull(), "review state is for owners and moderators");
        assertEquals("active", ok(get("/v1/communities/" + id, mod)).get("status").asText());

        JsonNode pending = ok(get("/v1/communities/" + id + "/members?status=pending", owner));
        assertEquals(1, pending.get("items").size());
        assertEquals(ana.id().toString(), pending.at("/items/0/user/id").asText());
        assertEquals(1, ok(get("/v1/communities/" + id + "/members?status=pending", mod)).get("items").size());
        expectError(403, "forbidden", get("/v1/communities/" + id + "/members?status=pending", ana));
        expectError(403, "forbidden", get("/v1/communities/" + id + "/members?status=pending", outsider));

        expect(204, put("/v1/communities/" + id + "/members/" + ana.id(), mod, m("status", "active")));
        assertEquals(3, memberCount(id));
        assertEquals(1, notificationCount(ana, "community_update"));
        assertEquals(0, ok(get("/v1/communities/" + id + "/members?status=pending", owner)).get("items").size());
        expect(204, delete("/v1/communities/" + id + "/membership", ana));
        assertEquals(2, memberCount(id));
    }

    @Test
    void moderatorsDeclineRequestsAndRemoveMembersWithoutBanning() throws Exception {
        var owner = newUser("owner");
        var mod = newUser("mod");
        var other = newUser("other");
        var ana = newUser("ana");
        UUID id = published(owner, "Careful Club", "joinPolicy", "approval");
        for (var u : List.of(mod, other))
            db.update("INSERT INTO irl.community_members (community_id, user_id, role) VALUES (:c, :u, 'moderator')", Db.p("c", id, "u", u.id()));
        db.update("UPDATE irl.communities SET member_count = 3 WHERE id = :id", Db.p("id", id));
        String base = "/v1/communities/" + id + "/members/";
        String membership = "/v1/communities/" + id + "/membership";

        ok(put(membership, ana, null));
        assertEquals(1, notificationCount(mod, "community_join_request"));
        expectError(403, "forbidden", put(base + ana.id(), newUser("outsider"), m("status", "removed")));
        expectError(400, "validation_failed", put(base + ana.id(), mod, m("status", "removed", "role", "member")));
        expect(204, put(base + ana.id(), mod, m("status", "removed")));
        assertEquals(0, db.count("SELECT count(*) FROM irl.community_members WHERE community_id = :c AND user_id = :u", Db.p("c", id, "u", ana.id())));
        assertTrue(ok(get("/v1/communities/" + id, ana)).get("me").isNull());
        assertEquals(0, notificationCount(mod, "community_join_request"), "the answered request leaves the moderators' activity");
        assertEquals(3, memberCount(id));
        expectError(404, "not_found", put(base + ana.id(), mod, m("status", "removed")));

        assertEquals("pending", ok(put(membership, ana, null)).get("status").asText(), "declined, not banned");
        assertEquals(1, notificationCount(mod, "community_join_request"), "a new request is announced again");
        expect(204, put(base + ana.id(), mod, m("status", "active")));
        String chat = ok(get("/v1/communities/" + id + "/conversation", ana)).get("id").asText();
        expect(204, put(base + ana.id(), mod, m("status", "removed")));
        assertEquals(3, memberCount(id));
        assertEquals(activeMembers(id), memberCount(id));
        expectError(404, "not_found", get("/v1/conversations/" + chat + "/messages", ana));
        assertEquals("pending", ok(put(membership, ana, null)).get("status").asText());

        expectError(400, "validation_failed", put(base + mod.id(), mod, m("status", "removed")));
        expectError(403, "forbidden", put(base + other.id(), mod, m("status", "removed")));
        expectError(409, "conflict", put(base + owner.id(), mod, m("status", "removed")));
        expect(204, put(base + other.id(), owner, m("status", "removed")));
        assertEquals(2, memberCount(id));
    }

    @Test
    void ownersCannotLeaveUntilTheyTransferOwnership() throws Exception {
        var owner = newUser("owner");
        var heir = newUser("heir");
        UUID id = published(owner, "Passing The Torch");
        ok(put("/v1/communities/" + id + "/membership", heir, null));
        expectError(409, "conflict", delete("/v1/communities/" + id + "/membership", owner));
        expectError(403, "forbidden", put("/v1/communities/" + id + "/members/" + owner.id(), heir, m("role", "member")));
        expectError(409, "conflict", put("/v1/communities/" + id + "/members/" + owner.id(), owner, m("role", "member")));
        expectError(403, "forbidden", put("/v1/communities/" + id + "/members/" + owner.id(), heir, m("role", "owner")));
        expect(204, put("/v1/communities/" + id + "/members/" + heir.id(), owner, m("role", "owner")));
        assertEquals(heir.id(), db.value("SELECT owner_id FROM irl.communities WHERE id = :id", Db.p("id", id), UUID.class));
        assertEquals("owner", ok(get("/v1/communities/" + id, heir)).at("/me/role").asText());
        assertEquals("moderator", ok(get("/v1/communities/" + id, owner)).at("/me/role").asText());
        expect(204, delete("/v1/communities/" + id + "/membership", owner));
        assertEquals(1, memberCount(id));
    }

    @Test
    void moderationRulesForRolesAndBans() throws Exception {
        var owner = newUser("owner");
        var mod = newUser("mod");
        var other = newUser("other");
        var member = newUser("member");
        UUID id = published(owner, "Moderated");
        for (var u : List.of(mod, other, member)) ok(put("/v1/communities/" + id + "/membership", u, null));
        String base = "/v1/communities/" + id + "/members/";
        expectError(403, "forbidden", put(base + mod.id(), member, m("role", "moderator")));
        expectError(403, "forbidden", put(base + member.id(), mod, m("role", "moderator")));
        expect(204, put(base + mod.id(), owner, m("role", "moderator")));
        expect(204, put(base + other.id(), owner, m("role", "moderator")));
        expectError(403, "forbidden", put(base + other.id(), mod, m("status", "banned")));
        expectError(403, "forbidden", put(base + member.id(), mod, m("role", "moderator")));
        expectError(404, "not_found", put(base + UUID.randomUUID(), mod, m("status", "banned")));
        expectError(400, "validation_failed", put(base + member.id(), mod, m()));
        expectError(400, "validation_failed", put(base + member.id(), mod, m("status", "pending")));
        expectError(400, "validation_failed", put(base + member.id(), mod, m("role", "emperor")));
        expectError(400, "validation_failed", put(base + mod.id(), mod, m("status", "banned")));

        expect(204, put(base + member.id(), mod, m("status", "banned")));
        assertEquals(3, memberCount(id));
        expectError(403, "forbidden", put("/v1/communities/" + id + "/membership", member, null));
        expectError(403, "forbidden", get("/v1/communities/" + id + "/posts", member));
        expectError(403, "forbidden", delete("/v1/communities/" + id + "/membership", member));
        assertEquals("banned", ok(get("/v1/communities/" + id + "/members?status=banned", owner)).at("/items/0/status").asText());
        expect(204, put(base + member.id(), owner, m("status", "active")));
        assertEquals(4, memberCount(id));
        expect(204, put(base + mod.id(), owner, m("role", "member")));
        expectError(403, "forbidden", put(base + member.id(), mod, m("status", "banned")));
    }

    @Test
    void membersListIsForMembersOnlyPaginatesAndSkipsBlockedPeople() throws Exception {
        var owner = newUser("owner");
        var viewer = newUser("viewer");
        var outsider = newUser("outsider");
        UUID id = published(owner, "Roll Call");
        ok(put("/v1/communities/" + id + "/membership", viewer, null));
        List<TestUser> others = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            var u = newUser("m" + i);
            others.add(u);
            ok(put("/v1/communities/" + id + "/membership", u, null));
            Thread.sleep(5);
        }
        blockDirect(viewer, others.get(1));
        expectError(403, "forbidden", get("/v1/communities/" + id + "/members", outsider));
        expectError(401, "unauthorized", get("/v1/communities/" + id + "/members", null));
        Set<String> seen = new HashSet<>();
        String cursor = null;
        int pages = 0;
        do {
            JsonNode page = ok(get("/v1/communities/" + id + "/members?limit=2" + (cursor == null ? "" : "&cursor=" + cursor), viewer));
            page.get("items").forEach(item -> assertTrue(seen.add(item.at("/user/id").asText())));
            cursor = page.get("nextCursor").isNull() ? null : page.get("nextCursor").asText();
            pages++;
        } while (cursor != null && pages < 10);
        assertEquals(5, seen.size(), "owner, viewer and three unblocked members");
        assertFalse(seen.contains(others.get(1).id().toString()));
        assertEquals("owner", ok(get("/v1/communities/" + id + "/members?limit=1", viewer)).at("/items/0/role").asText());
    }

    @Test
    void concurrentJoinsNeverMiscountMembers() throws Exception {
        var owner = newUser("owner");
        UUID id = published(owner, "Stampede");
        List<TestUser> crowd = new ArrayList<>();
        for (int i = 0; i < 16; i++) crowd.add(newUser("c" + i));
        ExecutorService pool = Executors.newFixedThreadPool(8);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (var user : crowd) {
                for (int repeat = 0; repeat < 2; repeat++) {
                    Callable<Integer> join = () -> put("/v1/communities/" + id + "/membership", user, null).status();
                    results.add(pool.submit(join));
                }
            }
            for (var result : results) assertEquals(200, result.get());
            List<Future<Integer>> leaves = new ArrayList<>();
            for (int i = 0; i < 8; i++) {
                var user = crowd.get(i);
                leaves.add(pool.submit(() -> delete("/v1/communities/" + id + "/membership", user).status()));
            }
            for (var leave : leaves) assertEquals(204, leave.get());
        } finally {
            pool.shutdown();
        }
        assertEquals(9, activeMembers(id));
        assertEquals(activeMembers(id), memberCount(id));
    }

    // ------------------------------------------------------------------ posts

    @Test
    void postsAreForMembersAndValidated() throws Exception {
        var owner = newUser("owner");
        var member = newUser("member");
        var outsider = newUser("outsider");
        UUID id = published(owner, "Chatty");
        ok(put("/v1/communities/" + id + "/membership", member, null));
        String path = "/v1/communities/" + id + "/posts";

        JsonNode created = ok(post(path, member, m("body", "  Anyone up for a sunrise run?  ")));
        assertEquals("Anyone up for a sunrise run?", created.get("body").asText());
        assertEquals(member.id().toString(), created.at("/author/id").asText());
        assertTrue(created.get("canDelete").asBoolean());
        assertFalse(created.get("pinned").asBoolean());
        assertEquals(1, ok(get(path, member)).get("items").size());

        expectError(403, "forbidden", post(path, outsider, m("body", "Hello")));
        expectError(403, "forbidden", get(path, outsider));
        expectError(401, "unauthorized", get(path, null));
        expectError(401, "unauthorized", post(path, null, m("body", "Hello")));
        assertTrue(post(path, member, m("body", "   ")).json().at("/error/fields").has("body"));
        assertTrue(post(path, member, m("body", "x".repeat(2001))).json().at("/error/fields").has("body"));
        assertEquals(201, post(path, member, m("body", "y".repeat(2000))).status());
        assertTrue(post(path, member, m("body", "Hi", "eventId", UUID.randomUUID())).json().at("/error/fields").has("eventId"));
        assertTrue(post(path, member, m("body", "Hi", "imageId", UUID.randomUUID())).json().at("/error/fields").has("imageId"));
        expectError(400, "validation_failed", post(path, member, m("body", "Hi", "color", "red")));
    }

    @Test
    void postsCanCarryAnEventAndAreIdempotent() throws Exception {
        var owner = newUser("owner");
        UUID id = published(owner, "Event Talk");
        UUID event = insertEvent("Open mic night", Instant.now().plus(Duration.ofDays(4)));
        String path = "/v1/communities/" + id + "/posts";
        var first = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path).header("Idempotency-Key", "post-key-0001"), owner,
                m("body", "Come along", "eventId", event));
        var replay = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path).header("Idempotency-Key", "post-key-0001"), owner,
                m("body", "Come along", "eventId", event));
        assertEquals(201, first.status(), first.body());
        assertEquals(first.json().get("id").asText(), replay.json().get("id").asText());
        assertEquals("Open mic night", first.json().at("/event/title").asText());
        assertEquals(1, db.count("SELECT count(*) FROM irl.community_posts WHERE community_id = :c", Db.p("c", id)));
        assertEquals(201, post(path, owner, m("body", "Again")).status());
        expectError(409, "duplicate", post(path, owner, m("body", "Again")));
        assertEquals(2, db.count("SELECT count(*) FROM irl.community_posts WHERE community_id = :c", Db.p("c", id)));
    }

    @Test
    void postsPaginateWithPinnedFirstAndHideBlockedAuthors() throws Exception {
        var owner = newUser("owner");
        var ana = newUser("ana");
        var pest = newUser("pest");
        UUID id = published(owner, "Busy Board");
        ok(put("/v1/communities/" + id + "/membership", ana, null));
        ok(put("/v1/communities/" + id + "/membership", pest, null));
        String path = "/v1/communities/" + id + "/posts";
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            ids.add(ok(post(path, i == 2 ? pest : ana, m("body", "post " + i))).get("id").asText());
            Thread.sleep(5);
        }
        expect(204, put(path + "/" + ids.get(0) + "/pin", owner, null));
        blockDirect(ana, pest);

        JsonNode first = ok(get(path + "?limit=2", ana));
        assertEquals("post 0", first.at("/items/0/body").asText());
        assertTrue(first.at("/items/0/pinned").asBoolean());
        assertEquals("post 4", first.at("/items/1/body").asText());
        assertEquals("post 3", first.at("/items/2/body").asText());
        JsonNode second = ok(get(path + "?limit=2&cursor=" + first.get("nextCursor").asText(), ana));
        assertEquals("post 1", second.at("/items/0/body").asText(), "the blocked author's post 2 is skipped and the pinned one is not repeated");
        assertEquals(1, second.get("items").size());
        assertTrue(second.get("nextCursor").isNull());
        assertEquals(5, ok(get(path, owner)).get("items").size());
    }

    @Test
    void pinningAndRemovingPostsFollowsRoles() throws Exception {
        var owner = newUser("owner");
        var mod = newUser("mod");
        var author = newUser("author");
        var other = newUser("other");
        UUID id = published(owner, "Rules Of The Board");
        for (var u : List.of(mod, author, other)) ok(put("/v1/communities/" + id + "/membership", u, null));
        ok(put("/v1/communities/" + id + "/members/" + mod.id(), owner, m("role", "moderator")));
        String path = "/v1/communities/" + id + "/posts";
        List<String> posts = new ArrayList<>();
        for (int i = 0; i < 5; i++) posts.add(ok(post(path, author, m("body", "p" + i))).get("id").asText());

        expectError(403, "forbidden", put(path + "/" + posts.get(0) + "/pin", author, null));
        expect(204, put(path + "/" + posts.get(0) + "/pin", mod, null));
        expect(204, put(path + "/" + posts.get(0) + "/pin", mod, null));
        expect(204, put(path + "/" + posts.get(1) + "/pin", mod, null));
        expect(204, put(path + "/" + posts.get(2) + "/pin", owner, null));
        expectError(409, "conflict", put(path + "/" + posts.get(3) + "/pin", owner, null));
        expect(204, delete(path + "/" + posts.get(2) + "/pin", mod));
        expect(204, put(path + "/" + posts.get(3) + "/pin", owner, null));
        expectError(404, "not_found", put(path + "/" + UUID.randomUUID() + "/pin", owner, null));

        assertFalse(ok(get(path, other)).get("items").get(0).get("canDelete").asBoolean());
        expectError(403, "forbidden", delete(path + "/" + posts.get(4), other));
        expect(204, delete(path + "/" + posts.get(4), author));
        expect(204, delete(path + "/" + posts.get(3), mod));
        expectError(404, "not_found", delete(path + "/" + posts.get(3), mod));
        expectError(401, "unauthorized", delete(path + "/" + posts.get(1), null));
        assertEquals("removed", db.value("SELECT status FROM irl.community_posts WHERE id = cast(:id AS uuid)", Db.p("id", posts.get(3)), String.class));
        assertEquals(3, ok(get(path, owner)).get("items").size());
    }

    // ------------------------------------------------------------------ events and notifications

    @Test
    void moderatorsAttachEventsAndMembersAreToldOncePerDay() throws Exception {
        var owner = newUser("owner");
        var member = newUser("member");
        var outsider = newUser("outsider");
        UUID id = published(owner, "Event Hosts");
        ok(put("/v1/communities/" + id + "/membership", member, null));
        UUID first = insertEvent("Trail day", Instant.now().plus(Duration.ofDays(2)));
        UUID second = insertEvent("Chai walk", Instant.now().plus(Duration.ofDays(3)));
        UUID past = insertEvent("Old news", Instant.now().minus(Duration.ofDays(5)));
        String path = "/v1/communities/" + id + "/events";

        expectError(403, "forbidden", post(path, member, m("eventId", first)));
        expectError(403, "forbidden", post(path, outsider, m("eventId", first)));
        expectError(401, "unauthorized", post(path, null, m("eventId", first)));
        expectError(400, "validation_failed", post(path, owner, m("eventId", UUID.randomUUID())));
        expect(204, post(path, owner, m("eventId", first)));
        expect(204, post(path, owner, m("eventId", first)));
        expect(204, post(path, owner, m("eventId", second)));
        expect(204, post(path, owner, m("eventId", past)));
        assertEquals(3, db.count("SELECT count(*) FROM irl.community_events WHERE community_id = :c", Db.p("c", id)));
        assertEquals(1, notificationCount(member, "community_update"), "one update per member per day");
        assertEquals(0, notificationCount(owner, "community_update"), "the actor is not notified");

        JsonNode list = ok(get(path, null)).get("items");
        assertEquals(2, list.size(), "upcoming events only");
        assertEquals("Trail day", list.get(0).get("title").asText());
        assertEquals("Chai walk", list.get(1).get("title").asText());
        JsonNode firstPage = ok(get(path + "?limit=1", null));
        assertEquals("Trail day", firstPage.at("/items/0/title").asText());
        assertEquals("Chai walk", ok(get(path + "?limit=1&cursor=" + firstPage.get("nextCursor").asText(), null)).at("/items/0/title").asText());
        assertEquals(2, ok(get("/v1/communities/" + id, null)).get("upcoming").size());

        expect(204, delete(path + "/" + first, owner));
        assertEquals(1, ok(get(path, null)).get("items").size());
        expectError(403, "forbidden", delete(path + "/" + second, member));
    }

    @Test
    void communityUpdatesAreRateLimitedPerCommunity() throws Exception {
        var owner = newUser("owner");
        var member = newUser("member");
        UUID id = published(owner, "Chatterbox");
        ok(put("/v1/communities/" + id + "/membership", member, null));
        List<Long> notified = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            UUID event = insertEvent("Meetup " + i, Instant.now().plus(Duration.ofDays(2 + i)));
            expect(204, post("/v1/communities/" + id + "/events", owner, m("eventId", event)));
            notified.add(notificationCount(member, "community_update"));
            db.update("DELETE FROM irl.notifications WHERE user_id = :u", Db.p("u", member.id())); // lets the daily dedupe pass so only the rate limit decides
        }
        assertEquals(List.of(1L, 1L, 1L, 1L, 1L, 1L, 0L, 0L), notified, "six announcements per community per hour, then silence");
        assertEquals(8, db.count("SELECT count(*) FROM irl.community_events WHERE community_id = :c", Db.p("c", id)), "attaching still works");
    }

    @Test
    void myCommunitiesListsMembershipsWithTheirState() throws Exception {
        var owner = newUser("owner");
        var ana = newUser("ana");
        UUID open = published(owner, "Mine Open");
        UUID gated = published(owner, "Mine Gated", "joinPolicy", "approval");
        ok(put("/v1/communities/" + open + "/membership", ana, null));
        ok(put("/v1/communities/" + gated + "/membership", ana, null));
        JsonNode mine = ok(get("/v1/me/communities", ana));
        assertEquals(2, mine.size());
        Set<String> states = new HashSet<>();
        mine.forEach(c -> states.add(c.at("/me/status").asText()));
        assertEquals(Set.of("active", "pending"), states);
        assertEquals(0, ok(get("/v1/me/communities", newUser("loner"))).size());
        expectError(401, "unauthorized", get("/v1/me/communities", null));
    }

    @Test
    void profilesListPublicMembershipsOnly() throws Exception {
        var owner = newUser("owner");
        var member = newUser("member");
        var stranger = newUser("stranger");
        UUID open = published(owner, "Profile Open");
        UUID secret = published(owner, "Profile Secret", "visibility", "private");
        ok(put("/v1/communities/" + open + "/membership", member, null));
        db.update("INSERT INTO irl.community_members (community_id, user_id) VALUES (:c, :u)", Db.p("c", secret, "u", member.id()));
        JsonNode asStranger = ok(get("/v1/users/" + member.id(), stranger));
        assertEquals(1, asStranger.get("communities").size());
        assertEquals(1, asStranger.at("/counts/communities").asInt());
        assertEquals(2, ok(get("/v1/users/" + member.id(), member)).get("communities").size());
        db.update("INSERT INTO irl.community_members (community_id, user_id) VALUES (:c, :u)", Db.p("c", secret, "u", stranger.id()));
        assertEquals(2, ok(get("/v1/users/" + member.id(), stranger)).get("communities").size(), "fellow members of a private community see it");
    }
}
