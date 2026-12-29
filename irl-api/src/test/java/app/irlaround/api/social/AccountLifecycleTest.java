package app.irlaround.api.social;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.communities.CommunitiesErasure;
import app.irlaround.api.messaging.MessagingErasure;
import app.irlaround.api.notifications.NotificationsErasure;
import app.irlaround.api.plans.PlansErasure;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** What happens to this stream's data when an account is deleted, and what the data export contains. */
class AccountLifecycleTest extends SocialTest {
    @Autowired SocialErasure social;
    @Autowired CommunitiesErasure communitiesErasure;
    @Autowired PlansErasure plansErasure;
    @Autowired MessagingErasure messagingErasure;
    @Autowired NotificationsErasure notificationsErasure;

    private void eraseEverything(UUID user) {
        social.erase(user);
        communitiesErasure.erase(user);
        plansErasure.erase(user);
        messagingErasure.erase(user);
        notificationsErasure.erase(user);
    }

    private UUID publishedCommunity(TestUser owner, String name) throws Exception {
        UUID id = UUID.fromString(ok(post("/v1/communities", owner, m("name", name, "cityId", cityId("blr")))).get("id").asText());
        db.update("UPDATE irl.communities SET status = 'active' WHERE id = :id", Db.p("id", id));
        return id;
    }

    private UUID plan(TestUser host, String title) throws Exception {
        return UUID.fromString(ok(post("/v1/plans", host, m("title", title, "options", List.of(m("title", "Option one"))))).get("id").asText());
    }

    private void joinPlan(UUID plan, TestUser user) throws Exception {
        String token = db.value("SELECT share_token FROM irl.squad_plans WHERE id = :id", Db.p("id", plan), String.class);
        ok(post("/v1/plans/shared/" + token + "/join", user, null));
    }

    @Test
    void deletingAnAccountRemovesTiesAndHandsOverWhatOthersDependOn() throws Exception {
        var leaver = newUser("leaver");
        var friend = newUser("friend");
        var heir = newUser("heir");
        var member = newUser("member");
        var pest = newUser("pest");

        // social graph
        ok(put("/v1/users/" + friend.id() + "/follow", leaver, null));
        ok(put("/v1/users/" + leaver.id() + "/follow", friend, null));
        ok(put("/v1/users/" + pest.id() + "/block", leaver, null));
        // communities: one with an heir, one with nobody else, one where the leaver is a plain member
        UUID shared = publishedCommunity(leaver, "Shared Club");
        ok(put("/v1/communities/" + shared + "/membership", heir, null));
        ok(put("/v1/communities/" + shared + "/membership", member, null));
        ok(put("/v1/communities/" + shared + "/members/" + heir.id(), leaver, m("role", "moderator")));
        UUID lonely = publishedCommunity(leaver, "Lonely Club");
        UUID other = publishedCommunity(friend, "Friend's Club");
        ok(put("/v1/communities/" + other + "/membership", leaver, null));
        String communityChat = ok(get("/v1/communities/" + shared + "/conversation", leaver)).get("id").asText();
        ok(post("/v1/conversations/" + communityChat + "/messages", leaver, m("body", "my secret address is 12 Hill Road", "clientMsgId", UUID.randomUUID())));
        ok(post("/v1/conversations/" + communityChat + "/messages", heir, m("body", "welcome", "clientMsgId", UUID.randomUUID())));
        ok(post("/v1/communities/" + shared + "/posts", leaver, m("body", "A post that stays")));

        // plans: one hosted with a member, one hosted alone, one where the leaver is only a member and voted
        UUID withMember = plan(leaver, "Hosted with people");
        joinPlan(withMember, member);
        UUID alone = plan(leaver, "Hosted alone");
        UUID theirs = plan(friend, "Friend's plan");
        joinPlan(theirs, leaver);
        String option = ok(get("/v1/plans/" + theirs, friend)).at("/options/0/id").asText();
        ok(put("/v1/plans/" + theirs + "/votes", leaver, m("optionIds", List.of(option))));
        followDirect(heir, leaver);
        followDirect(friend, leaver);
        ok(post("/v1/plans/" + theirs + "/invitations", leaver, m("userIds", List.of(heir.id()))));
        ok(post("/v1/plans/" + withMember + "/invitations", leaver, m("userIds", List.of(friend.id()))));

        // chats
        String dm = ok(post("/v1/conversations/dm", leaver, m("userId", friend.id()))).get("id").asText();
        ok(post("/v1/conversations/" + dm + "/messages", leaver, m("body", "private words", "clientMsgId", UUID.randomUUID())));
        ok(post("/v1/conversations/" + dm + "/messages", friend, m("body", "reply", "clientMsgId", UUID.randomUUID())));
        // notifications the leaver received and ones other people received about the leaver
        assertTrue(notificationCount(friend, "follow") >= 1);
        assertTrue(notificationCount(leaver, "follow") >= 1);

        eraseEverything(leaver.id());

        assertEquals(0, db.count("SELECT count(*) FROM irl.follows WHERE follower_id = :u OR followee_id = :u", Db.p("u", leaver.id())));
        assertEquals(0, db.count("SELECT count(*) FROM irl.blocks WHERE blocker_id = :u OR blocked_id = :u", Db.p("u", leaver.id())));

        assertEquals(heir.id(), db.value("SELECT owner_id FROM irl.communities WHERE id = :id", Db.p("id", shared), UUID.class), "the moderator inherits the community");
        assertEquals("owner", db.value("SELECT role FROM irl.community_members WHERE community_id = :c AND user_id = :u", Db.p("c", shared, "u", heir.id()), String.class));
        assertEquals(2, db.value("SELECT member_count FROM irl.communities WHERE id = :id", Db.p("id", shared), Integer.class));
        assertEquals("removed", db.value("SELECT status FROM irl.communities WHERE id = :id", Db.p("id", lonely), String.class));
        assertEquals(1, db.value("SELECT member_count FROM irl.communities WHERE id = :id", Db.p("id", other), Integer.class), "counts follow the departed member");
        assertEquals(0, db.count("SELECT count(*) FROM irl.community_members WHERE user_id = :u", Db.p("u", leaver.id())));
        assertEquals(1, db.count("SELECT count(*) FROM irl.community_posts WHERE community_id = :c AND status = 'visible'", Db.p("c", shared)), "posts stay");

        assertEquals(1, db.count("SELECT count(*) FROM irl.squad_plan_members WHERE plan_id = :p AND user_id = :u AND role = 'host'", Db.p("p", withMember, "u", member.id())), "the member becomes host");
        assertEquals("voting", db.value("SELECT status FROM irl.squad_plans WHERE id = :id", Db.p("id", withMember), String.class));
        assertEquals("cancelled", db.value("SELECT status FROM irl.squad_plans WHERE id = :id", Db.p("id", alone), String.class));
        assertEquals(0, db.count("SELECT count(*) FROM irl.squad_plan_members WHERE user_id = :u", Db.p("u", leaver.id())));
        assertEquals(0, db.count("SELECT count(*) FROM irl.squad_plan_votes WHERE user_id = :u", Db.p("u", leaver.id())));
        assertEquals(0, db.count("SELECT count(*) FROM irl.invitations WHERE inviter_id = :u OR invitee_id = :u", Db.p("u", leaver.id())));
        assertEquals(0, db.count("SELECT count(*) FROM irl.invitations WHERE plan_id IN (:a, :b)", Db.p("a", theirs, "b", withMember)));

        assertEquals(0, db.count("SELECT count(*) FROM irl.conversations WHERE id = cast(:c AS uuid)", Db.p("c", dm)), "direct threads are deleted");
        assertEquals(0, db.count("SELECT count(*) FROM irl.messages WHERE conversation_id = cast(:c AS uuid)", Db.p("c", dm)));
        assertEquals(0, db.count("SELECT count(*) FROM irl.conversation_members WHERE user_id = :u", Db.p("u", leaver.id())));
        List<Map<String, Object>> removed = db.list("SELECT body, sender_id, deleted_at FROM irl.messages WHERE conversation_id = cast(:c AS uuid) ORDER BY id", Db.p("c", communityChat),
                (rs, i) -> Map.of("body", rs.getString("body"), "sender", String.valueOf(rs.getObject("sender_id")), "deleted", rs.getObject("deleted_at") != null));
        assertEquals("[removed]", removed.get(0).get("body"));
        assertEquals("null", removed.get(0).get("sender"));
        assertEquals(true, removed.get(0).get("deleted"));
        assertEquals("welcome", removed.get(1).get("body"), "other people's messages are untouched");
        assertFalse(db.exists("SELECT 1 FROM irl.messages WHERE body LIKE '%12 Hill Road%'", Db.p()));

        assertEquals(0, db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u OR actor_id = :u", Db.p("u", leaver.id())));
        eraseEverything(leaver.id());
    }

    @Test
    void theExportListsEverythingStoredAboutThePerson() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        ok(put("/v1/users/" + ben.id() + "/follow", ana, null));
        ok(put("/v1/users/" + ana.id() + "/follow", ben, null));
        var pest = newUser("pest");
        ok(put("/v1/users/" + pest.id() + "/block", ana, null));
        UUID community = publishedCommunity(ana, "Export Club");
        ok(post("/v1/communities/" + community + "/posts", ana, m("body", "Export me")));
        UUID plan = plan(ana, "Export plan");
        String option = ok(get("/v1/plans/" + plan, ana)).at("/options/0/id").asText();
        ok(put("/v1/plans/" + plan + "/votes", ana, m("optionIds", List.of(option))));
        ok(post("/v1/plans/" + plan + "/invitations", ana, m("userIds", List.of(ben.id()), "message", "Come")));
        String dm = ok(post("/v1/conversations/dm", ana, m("userId", ben.id()))).get("id").asText();
        ok(post("/v1/conversations/" + dm + "/messages", ana, m("body", "Export this message", "clientMsgId", UUID.randomUUID())));

        Map<String, Object> graph = social.export(ana.id());
        assertEquals(List.of(ben.username()), ((List<Map<String, Object>>) graph.get("following")).stream().map(r -> r.get("username")).toList());
        assertEquals(1, ((List<?>) graph.get("followers")).size());
        assertEquals(List.of(pest.username()), ((List<Map<String, Object>>) graph.get("blocked")).stream().map(r -> r.get("username")).toList());

        Map<String, Object> communities = communitiesErasure.export(ana.id());
        assertEquals("Export Club", ((List<Map<String, Object>>) communities.get("memberships")).get(0).get("community"));
        assertEquals("Export me", ((List<Map<String, Object>>) communities.get("posts")).get(0).get("body"));

        Map<String, Object> plans = plansErasure.export(ana.id());
        assertEquals("Export plan", ((List<Map<String, Object>>) plans.get("plans")).get(0).get("title"));
        assertEquals("Option one", ((List<Map<String, Object>>) plans.get("votes")).get(0).get("option"));
        assertEquals("sent", ((List<Map<String, Object>>) plans.get("invitations")).get(0).get("direction"));

        Map<String, Object> messages = messagingErasure.export(ana.id());
        assertEquals("Export this message", ((List<Map<String, Object>>) messages.get("messages")).get(0).get("body"));
        assertEquals(1, ((List<?>) messages.get("conversations")).size());

        Map<String, Object> notifications = notificationsErasure.export(ben.id());
        assertTrue(((List<?>) notifications.get("notifications")).size() >= 2);
        for (Object section : List.of(graph, communities, plans, messages, notifications)) {
            String text = json.writeValueAsString(section);
            assertFalse(text.contains("@test.invalid"), "no email addresses in the export");
        }
    }

    @Test
    void deletedAccountsDisappearFromProfilesAndLists() throws Exception {
        var ana = newUser("ana");
        var ghost = newUser("ghost");
        ok(put("/v1/users/" + ghost.id() + "/follow", ana, null));
        assertEquals(1, ok(get("/v1/users/" + ana.id() + "/following", ana)).get("items").size());
        db.update("UPDATE irl.users SET status = 'deleted' WHERE id = :id", Db.p("id", ghost.id()));
        assertEquals(0, ok(get("/v1/users/" + ana.id() + "/following", ana)).get("items").size());
        expectError(404, "not_found", get("/v1/users/" + ghost.id(), ana));
        expectError(404, "not_found", get("/v1/users/" + ghost.id() + "/followers", ana));
    }
}
