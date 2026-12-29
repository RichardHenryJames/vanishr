package app.irlaround.api.messaging;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.social.SocialTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MessagingTest extends SocialTest {
    private String dm(TestUser from, TestUser to) throws Exception {
        return ok(post("/v1/conversations/dm", from, m("userId", to.id()))).get("id").asText();
    }

    private JsonNode send(TestUser user, String conversation, String body) throws Exception {
        return ok(post("/v1/conversations/" + conversation + "/messages", user, m("body", body, "clientMsgId", UUID.randomUUID())));
    }

    private JsonNode messages(TestUser user, String conversation, String query) throws Exception {
        return ok(get("/v1/conversations/" + conversation + "/messages" + query, user));
    }

    private JsonNode conversationsOf(TestUser user) throws Exception {
        return ok(get("/v1/conversations", user)).get("items");
    }

    private JsonNode find(JsonNode items, String id) {
        for (JsonNode item : items) if (item.get("id").asText().equals(id)) return item;
        return null;
    }

    private UUID publishedCommunity(TestUser owner, String name, Object... extra) throws Exception {
        var body = m("name", name, "cityId", cityId("blr"));
        for (int i = 0; i < extra.length; i += 2) body.put((String) extra[i], extra[i + 1]);
        UUID id = UUID.fromString(ok(post("/v1/communities", owner, body)).get("id").asText());
        db.update("UPDATE irl.communities SET status = 'active' WHERE id = :id", Db.p("id", id));
        return id;
    }

    private UUID plan(TestUser host, String title) throws Exception {
        return UUID.fromString(ok(post("/v1/plans", host, m("title", title, "options", List.of(m("title", "Option A"))))).get("id").asText());
    }

    private void joinPlan(UUID plan, TestUser user) throws Exception {
        String token = db.value("SELECT share_token FROM irl.squad_plans WHERE id = :id", Db.p("id", plan), String.class);
        ok(post("/v1/plans/shared/" + token + "/join", user, null));
    }

    // ------------------------------------------------------------------ direct messages

    @Test
    void startingADirectThreadReturnsTheSameConversationBothWays() throws Exception {
        var ana = newUser("Ana");
        var ben = newUser("Ben");
        JsonNode created = ok(post("/v1/conversations/dm", ana, m("userId", ben.id())));
        assertEquals("dm", created.get("kind").asText());
        assertEquals("Ben", created.get("title").asText());
        assertEquals("@" + ben.username(), created.get("subtitle").asText());
        assertEquals(ben.id().toString(), created.at("/participants/0/id").asText());
        assertEquals(0, created.get("unreadCount").asInt());
        assertFalse(created.get("muted").asBoolean());
        assertTrue(created.get("lastMessage").isNull());
        assertEquals("user", created.at("/target/kind").asText());
        assertEquals(ben.username(), created.at("/target/username").asText());
        assertEquals(created.get("id").asText(), dm(ana, ben));
        assertEquals(created.get("id").asText(), dm(ben, ana));
        assertEquals(1, db.count("SELECT count(*) FROM irl.conversations WHERE kind = 'dm' AND dm_key LIKE :a AND dm_key LIKE :b",
                Db.p("a", "%" + ana.id() + "%", "b", "%" + ben.id() + "%")));
    }

    @Test
    void directThreadValidationAndBlocks() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        var ghost = newUser("ghost");
        expectError(400, "validation_failed", post("/v1/conversations/dm", ana, m("userId", ana.id())));
        expectError(400, "validation_failed", post("/v1/conversations/dm", ana, m()));
        expectError(404, "not_found", post("/v1/conversations/dm", ana, m("userId", UUID.randomUUID())));
        expectError(401, "unauthorized", post("/v1/conversations/dm", null, m("userId", ben.id())));
        db.update("UPDATE irl.users SET status = 'suspended' WHERE id = :id", Db.p("id", ghost.id()));
        expectError(404, "not_found", post("/v1/conversations/dm", ana, m("userId", ghost.id())));
        blockDirect(ben, ana);
        expectError(403, "blocked", post("/v1/conversations/dm", ana, m("userId", ben.id())));
        expectError(403, "blocked", post("/v1/conversations/dm", ben, m("userId", ana.id())));
    }

    @Test
    void peopleWithNoFollowRelationshipGetFiveNewThreadsADay() throws Exception {
        var ana = newUser("ana");
        List<TestUser> strangers = new ArrayList<>();
        for (int i = 0; i < 6; i++) strangers.add(newUser("s" + i));
        for (int i = 0; i < 5; i++) dm(ana, strangers.get(i));
        expectError(429, "rate_limited", post("/v1/conversations/dm", ana, m("userId", strangers.get(5).id())));
        assertEquals(dm(ana, strangers.get(0)), dm(ana, strangers.get(0)), "an existing thread is returned and does not count");
        var follower = newUser("follower");
        followDirect(follower, ana);
        assertNotEquals(null, dm(ana, follower), "people who follow you are not outreach");
        var followed = newUser("followed");
        followDirect(ana, followed);
        expectError(429, "rate_limited", post("/v1/conversations/dm", ana, m("userId", followed.id())));
        assertNotEquals(null, dm(strangers.get(5), ana), "the limit is per person who starts threads");
    }

    @Test
    void aThreadAppearsForTheRecipientWithTheFirstMessageAndCountsUnread() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        String thread = dm(ana, ben);
        assertEquals(1, conversationsOf(ana).size());
        assertEquals(0, conversationsOf(ben).size(), "nothing for the recipient until someone writes");
        send(ana, thread, "Hey Ben");
        send(ana, thread, "Are you coming?");
        send(ana, thread, "Reply when free");
        JsonNode item = find(conversationsOf(ben), thread);
        assertEquals(3, item.get("unreadCount").asInt());
        assertEquals("Reply when free", item.at("/lastMessage/body").asText());
        assertEquals(ana.id().toString(), item.at("/lastMessage/sender/id").asText());
        assertEquals(0, find(conversationsOf(ana), thread).get("unreadCount").asInt(), "your own messages are not unread");

        long second = messages(ben, thread, "").at("/items/1/id").asLong();
        expect(204, post("/v1/conversations/" + thread + "/read", ben, m("lastMessageId", second)));
        assertEquals(1, find(conversationsOf(ben), thread).get("unreadCount").asInt());
        expect(204, post("/v1/conversations/" + thread + "/read", ben, m("lastMessageId", 1)));
        assertEquals(1, find(conversationsOf(ben), thread).get("unreadCount").asInt(), "reading an older message never makes things unread again");
        expect(204, post("/v1/conversations/" + thread + "/read", ben, m("lastMessageId", 999999999)));
        assertEquals(0, find(conversationsOf(ben), thread).get("unreadCount").asInt());
        expectError(400, "validation_failed", post("/v1/conversations/" + thread + "/read", ben, m()));
    }

    // ------------------------------------------------------------------ sending and reading

    @Test
    void messagesAreTrimmedOrderedAndPaged() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        String thread = dm(ana, ben);
        JsonNode first = send(ana, thread, "   Hello there  ");
        assertEquals("Hello there", first.get("body").asText());
        assertEquals("text", first.get("kind").asText());
        assertFalse(first.get("deleted").asBoolean());
        assertEquals(thread, first.get("conversationId").asText());
        for (int i = 2; i <= 7; i++) send(i % 2 == 0 ? ben : ana, thread, "message " + i);

        JsonNode latest = messages(ana, thread, "?limit=3");
        assertEquals(3, latest.get("items").size());
        assertTrue(latest.get("hasMore").asBoolean());
        assertEquals("message 5", latest.at("/items/0/body").asText(), "the newest three, oldest first");
        assertEquals("message 7", latest.at("/items/2/body").asText());
        long oldestShown = latest.at("/items/0/id").asLong();
        JsonNode older = messages(ana, thread, "?limit=3&before=" + oldestShown);
        assertEquals("message 2", older.at("/items/0/body").asText());
        assertEquals("message 4", older.at("/items/2/body").asText());
        assertTrue(older.get("hasMore").asBoolean());
        JsonNode oldest = messages(ana, thread, "?limit=3&before=" + older.at("/items/0/id").asLong());
        assertEquals(1, oldest.get("items").size());
        assertFalse(oldest.get("hasMore").asBoolean());

        long cursor = latest.at("/items/2/id").asLong();
        assertEquals(0, messages(ben, thread, "?after=" + cursor).get("items").size());
        send(ana, thread, "a new one");
        JsonNode polled = messages(ben, thread, "?after=" + cursor);
        assertEquals(1, polled.get("items").size());
        assertEquals("a new one", polled.at("/items/0/body").asText());
        assertFalse(polled.get("hasMore").asBoolean());
        JsonNode catchUp = messages(ben, thread, "?after=0&limit=2");
        assertEquals(2, catchUp.get("items").size());
        assertTrue(catchUp.get("hasMore").asBoolean());
        assertEquals("Hello there", catchUp.at("/items/0/body").asText(), "after= reads forward in ascending order");
        expectError(400, "validation_failed", get("/v1/conversations/" + thread + "/messages?before=5&after=1", ana));
    }

    @Test
    void pageSizeIsCappedAtFifty() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        String thread = dm(ana, ben);
        db.update("INSERT INTO irl.messages (conversation_id, sender_id, body) SELECT cast(:c AS uuid), cast(:u AS uuid), 'bulk ' || g FROM generate_series(1, 60) g",
                Db.p("c", thread, "u", ana.id().toString()));
        JsonNode page = messages(ana, thread, "?limit=500");
        assertEquals(50, page.get("items").size());
        assertTrue(page.get("hasMore").asBoolean());
        assertEquals("bulk 60", page.at("/items/49/body").asText());
        assertEquals(30, messages(ana, thread, "").get("items").size(), "default page is 30");
        assertEquals(1, messages(ana, thread, "?limit=0").get("items").size());
    }

    @Test
    void sendValidatesBodiesAndReplies() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        var cy = newUser("cy");
        String thread = dm(ana, ben);
        String other = dm(ana, cy);
        String path = "/v1/conversations/" + thread + "/messages";
        assertTrue(post(path, ana, m("body", "   ")).json().at("/error/fields").has("body"));
        assertTrue(post(path, ana, m()).json().at("/error/fields").has("body"));
        assertTrue(post(path, ana, m("body", "x".repeat(2001))).json().at("/error/fields").has("body"));
        assertEquals(201, post(path, ana, m("body", "y".repeat(2000))).status());
        long mine = send(ana, thread, "original").get("id").asLong();
        long elsewhere = send(ana, other, "in another chat").get("id").asLong();
        JsonNode reply = ok(post(path, ben, m("body", "replying", "replyToId", mine)));
        assertEquals(mine, reply.get("replyToId").asLong());
        assertTrue(post(path, ben, m("body", "bad reply", "replyToId", elsewhere)).json().at("/error/fields").has("replyToId"));
        assertTrue(post(path, ben, m("body", "bad reply", "replyToId", 999999999L)).json().at("/error/fields").has("replyToId"));
        expectError(400, "validation_failed", post(path, ben, m("body", "x", "unknown", 1)));
        expectError(401, "unauthorized", post(path, null, m("body", "hello")));
    }

    @Test
    void clientMessageIdsMakeSendingIdempotent() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        String thread = dm(ana, ben);
        UUID clientId = UUID.randomUUID();
        var first = post("/v1/conversations/" + thread + "/messages", ana, m("body", "once only", "clientMsgId", clientId));
        var again = post("/v1/conversations/" + thread + "/messages", ana, m("body", "once only", "clientMsgId", clientId));
        var different = post("/v1/conversations/" + thread + "/messages", ana, m("body", "edited text, same id", "clientMsgId", clientId));
        assertEquals(201, first.status());
        assertEquals(first.json().get("id").asLong(), again.json().get("id").asLong());
        assertEquals(first.json().get("id").asLong(), different.json().get("id").asLong());
        assertEquals(clientId.toString(), first.json().get("clientMsgId").asText());
        assertEquals(1, db.count("SELECT count(*) FROM irl.messages WHERE conversation_id = cast(:c AS uuid)", Db.p("c", thread)));
        var theirs = post("/v1/conversations/" + thread + "/messages", ben, m("body", "same id, other sender", "clientMsgId", clientId));
        assertNotEquals(first.json().get("id").asLong(), theirs.json().get("id").asLong());
        assertEquals(2, db.count("SELECT count(*) FROM irl.messages WHERE conversation_id = cast(:c AS uuid)", Db.p("c", thread)));
    }

    @Test
    void concurrentRetriesOfTheSameMessageCreateOne() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        String thread = dm(ana, ben);
        UUID clientId = UUID.randomUUID();
        var pool = java.util.concurrent.Executors.newFixedThreadPool(6);
        try {
            List<java.util.concurrent.Future<Long>> results = new ArrayList<>();
            for (int i = 0; i < 6; i++) {
                results.add(pool.submit(() -> post("/v1/conversations/" + thread + "/messages", ana, m("body", "retry me", "clientMsgId", clientId)).json().get("id").asLong()));
            }
            long id = results.get(0).get();
            for (var result : results) assertEquals(id, result.get());
        } finally {
            pool.shutdown();
        }
        assertEquals(1, db.count("SELECT count(*) FROM irl.messages WHERE conversation_id = cast(:c AS uuid)", Db.p("c", thread)));
    }

    @Test
    void sendingIsLimitedToThirtyMessagesAMinute() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        String thread = dm(ana, ben);
        for (int i = 0; i < 30; i++) assertEquals(201, post("/v1/conversations/" + thread + "/messages", ana, m("body", "m" + i)).status());
        var limited = post("/v1/conversations/" + thread + "/messages", ana, m("body", "one too many"));
        expectError(429, "rate_limited", limited);
        assertTrue(Integer.parseInt(limited.header("Retry-After")) >= 1);
        assertEquals(201, post("/v1/conversations/" + thread + "/messages", ben, m("body", "someone else is fine")).status());
        UUID repeat = UUID.randomUUID();
        rateLimits.reset();
        assertEquals(201, post("/v1/conversations/" + thread + "/messages", ana, m("body", "x", "clientMsgId", repeat)).status());
    }

    @Test
    void strangersCannotReadSendOrManageAConversation() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        var spy = newUser("spy");
        String thread = dm(ana, ben);
        long message = send(ana, thread, "private chat").get("id").asLong();
        String base = "/v1/conversations/" + thread;
        expectError(404, "not_found", get(base + "/messages", spy));
        expectError(404, "not_found", post(base + "/messages", spy, m("body", "hi")));
        expectError(404, "not_found", post(base + "/read", spy, m("lastMessageId", message)));
        expectError(404, "not_found", put(base + "/mute", spy, m("muted", true)));
        expectError(404, "not_found", delete(base + "/messages/" + message, spy));
        expectError(404, "not_found", get("/v1/conversations/" + UUID.randomUUID() + "/messages", ana));
        expectError(401, "unauthorized", get(base + "/messages", null));
        expectError(401, "unauthorized", get("/v1/conversations", null));
        assertEquals(0, conversationsOf(spy).size());
    }

    @Test
    void blockingHidesDirectThreadsAndStopsSending() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        String thread = dm(ana, ben);
        send(ana, thread, "before the block");
        assertNotEquals(null, find(conversationsOf(ben), thread));
        blockDirect(ben, ana);
        expectError(403, "blocked", post("/v1/conversations/" + thread + "/messages", ana, m("body", "still there?")));
        expectError(403, "blocked", post("/v1/conversations/" + thread + "/messages", ben, m("body", "go away")));
        expectError(404, "not_found", get("/v1/conversations/" + thread + "/messages", ana));
        expectError(404, "not_found", get("/v1/conversations/" + thread + "/messages", ben));
        assertEquals(null, find(conversationsOf(ana), thread));
        assertEquals(null, find(conversationsOf(ben), thread));
        db.update("DELETE FROM irl.blocks WHERE blocker_id = :b AND blocked_id = :a", Db.p("b", ben.id(), "a", ana.id()));
        assertNotEquals(null, find(conversationsOf(ana), thread));
        assertEquals(1, messages(ana, thread, "").get("items").size());
        send(ana, thread, "back again");
    }

    @Test
    void deletingMessages() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        String thread = dm(ana, ben);
        long mine = send(ana, thread, "regret this").get("id").asLong();
        long theirs = send(ben, thread, "from ben").get("id").asLong();
        String base = "/v1/conversations/" + thread + "/messages/";
        expectError(403, "forbidden", delete(base + theirs, ana));
        expectError(404, "not_found", delete(base + 999999999L, ana));
        expect(204, delete(base + mine, ana));
        expect(204, delete(base + mine, ana));
        JsonNode shown = messages(ben, thread, "").get("items");
        assertTrue(shown.get(0).get("deleted").asBoolean());
        assertEquals("", shown.get(0).get("body").asText());
        assertEquals(1, find(conversationsOf(ana), thread).get("unreadCount").asInt());
        long extra = send(ana, thread, "another").get("id").asLong();
        expect(204, delete(base + extra, ana));
        assertEquals(0, find(conversationsOf(ben), thread).get("unreadCount").asInt(), "deleted messages are not unread");
        expectError(401, "unauthorized", delete(base + mine, null));
    }

    @Test
    void oneConversationCanBeFetchedByItsMembersOnly() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        var spy = newUser("spy");
        String thread = dm(ana, ben);
        send(ana, thread, "hi");
        JsonNode listed = find(conversationsOf(ben), thread);
        assertEquals(listed, ok(get("/v1/conversations/" + thread, ben)));
        expectError(404, "not_found", get("/v1/conversations/" + thread, spy));
        expectError(404, "not_found", get("/v1/conversations/" + UUID.randomUUID(), ana));
        expectError(401, "unauthorized", get("/v1/conversations/" + thread, null));
        blockDirect(ben, ana);
        expectError(404, "not_found", get("/v1/conversations/" + thread, ana));

        var owner = newUser("owner");
        var member = newUser("member");
        UUID community = publishedCommunity(owner, "Fetch Club");
        ok(put("/v1/communities/" + community + "/membership", member, null));
        String chat = ok(get("/v1/communities/" + community + "/conversation", owner)).get("id").asText();
        assertEquals("Fetch Club", ok(get("/v1/conversations/" + chat, member)).get("title").asText());
        assertNotEquals(null, find(conversationsOf(member), chat), "fetching it adds the member, like opening it");
        expectError(404, "not_found", get("/v1/conversations/" + chat, spy));
    }

    @Test
    void theUnreadTotalLeavesOutMutedAndBlockedChats() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        var cy = newUser("cy");
        var dee = newUser("dee");
        String withBen = dm(ben, ana);
        String withCy = dm(cy, ana);
        send(ben, withBen, "one");
        send(ben, withBen, "two");
        send(cy, withCy, "three");
        var owner = newUser("owner");
        UUID club = publishedCommunity(owner, "Badge Club");
        ok(put("/v1/communities/" + club + "/membership", ana, null));
        ok(put("/v1/communities/" + club + "/membership", dee, null));
        String chat = ok(get("/v1/communities/" + club + "/conversation", ana)).get("id").asText();
        ok(get("/v1/communities/" + club + "/conversation", dee));
        send(dee, chat, "four");

        JsonNode unread = ok(get("/v1/conversations/unread-count", ana));
        assertEquals(4, unread.get("count").asInt());
        assertEquals(3, unread.get("conversations").asInt());
        expect(204, put("/v1/conversations/" + withCy + "/mute", ana, m("muted", true)));
        assertEquals(3, ok(get("/v1/conversations/unread-count", ana)).get("count").asInt());
        blockDirect(ana, ben);
        blockDirect(dee, ana);
        JsonNode after = ok(get("/v1/conversations/unread-count", ana));
        assertEquals(0, after.get("count").asInt());
        assertEquals(0, after.get("conversations").asInt());
        assertEquals(0, find(conversationsOf(ana), chat).get("unreadCount").asInt(), "a blocked sender's messages are not unread in the list either");
        expectError(401, "unauthorized", get("/v1/conversations/unread-count", null));
    }

    // ------------------------------------------------------------------ notifications

    @Test
    void messageNotificationsAreLimitedToOnePerConversationPerFiveMinutes() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        String thread = dm(ana, ben);
        send(ana, thread, "one");
        send(ana, thread, "two");
        send(ana, thread, "three");
        assertEquals(1, notificationCount(ben, "message"));
        JsonNode note = ok(get("/v1/notifications", ben)).get("items").get(0);
        assertEquals("message", note.get("type").asText());
        assertEquals("conversation", note.at("/target/kind").asText());
        assertEquals(thread, note.at("/target/id").asText());
        assertEquals("ana", note.at("/title").asText().toLowerCase().substring(0, 3));
        assertEquals(0, notificationCount(ana, "message"), "never for your own messages");

        long last = messages(ben, thread, "").at("/items/2/id").asLong();
        expect(204, post("/v1/conversations/" + thread + "/read", ben, m("lastMessageId", last)));
        assertEquals(0, ok(get("/v1/notifications/unread-count", ben)).get("count").asInt(), "reading the chat clears its notification");
        send(ana, thread, "four");
        assertEquals(1, notificationCount(ben, "message"), "still inside the five minutes");
        db.update("UPDATE irl.notifications SET created_at = now() - interval '10 minutes', dedupe_key = 'old' WHERE user_id = :u AND type = 'message'", Db.p("u", ben.id()));
        long four = messages(ben, thread, "").at("/items/3/id").asLong();
        expect(204, post("/v1/conversations/" + thread + "/read", ben, m("lastMessageId", four)));
        send(ana, thread, "five");
        assertEquals(2, notificationCount(ben, "message"));
    }

    @Test
    void mutedConversationsAndPreferencesSilenceMessagePushes() throws Exception {
        var ana = newUser("ana");
        var ben = newUser("ben");
        var cy = newUser("cy");
        String token = pushToken(ben);
        String thread = dm(ana, ben);
        send(ana, thread, "ping");
        assertEquals(1, awaitPushes(token, 1).size());
        assertEquals("ping", push.forToken(token).get(0).message().body());

        expect(204, put("/v1/conversations/" + thread + "/mute", ben, m("muted", true)));
        assertTrue(find(conversationsOf(ben), thread).get("muted").asBoolean());
        long last = messages(ben, thread, "").at("/items/0/id").asLong();
        expect(204, post("/v1/conversations/" + thread + "/read", ben, m("lastMessageId", last)));
        db.update("DELETE FROM irl.notifications WHERE user_id = :u", Db.p("u", ben.id()));
        send(ana, thread, "muted ping");
        assertEquals(0, notificationCount(ben, "message"));
        Thread.sleep(300);
        assertEquals(1, push.forToken(token).size());
        expect(204, put("/v1/conversations/" + thread + "/mute", ben, m("muted", false)));
        assertFalse(find(conversationsOf(ben), thread).get("muted").asBoolean());

        String other = dm(cy, ben);
        setPreference(ben, "messages", false);
        send(cy, other, "no push please");
        assertEquals(1, notificationCount(ben, "message"), "the in-app notification is still written");
        Thread.sleep(300);
        assertEquals(1, push.forToken(token).size(), "but the push honours the preference");
    }

    @Test
    void conversationsListMostRecentFirstWithPaging() throws Exception {
        var ana = newUser("ana");
        List<String> threads = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            var friend = newUser("friend" + i);
            followDirect(ana, friend);
            String thread = dm(ana, friend);
            send(ana, thread, "hello " + i);
            threads.add(thread);
            Thread.sleep(5);
        }
        send(ana, threads.get(0), "bump");
        JsonNode first = ok(get("/v1/conversations?limit=3", ana));
        assertEquals(3, first.get("items").size());
        assertEquals(threads.get(0), first.at("/items/0/id").asText());
        assertEquals(threads.get(3), first.at("/items/1/id").asText());
        JsonNode second = ok(get("/v1/conversations?limit=3&cursor=" + first.get("nextCursor").asText(), ana));
        assertEquals(1, second.get("items").size());
        assertEquals(threads.get(1), second.at("/items/0/id").asText());
        assertTrue(second.get("nextCursor").isNull());
        expectError(400, "validation_failed", get("/v1/conversations?cursor=nope", ana));
    }

    // ------------------------------------------------------------------ event, plan and community chats

    @Test
    void eventChatsAreForAttendeesCreatorsOrganizersAndStaff() throws Exception {
        var attendee = newUser("attendee");
        var other = newUser("other");
        var stranger = newUser("stranger");
        var creator = newUser("creator");
        var organizer = newUser("organizer");
        var moderator = staff();
        UUID event = insertEvent("Chat gig", Instant.now().plus(Duration.ofDays(3)));
        UUID org = db.value("INSERT INTO irl.organizers (owner_id, slug, name) VALUES (:u, :s, 'Org') RETURNING id", Db.p("u", organizer.id(), "s", "org-" + UUID.randomUUID().toString().substring(0, 8)), UUID.class);
        db.update("INSERT INTO irl.organizer_members (organizer_id, user_id, role) VALUES (:o, :u, 'owner')", Db.p("o", org, "u", organizer.id()));
        db.update("UPDATE irl.events SET created_by = :c, organizer_id = :o WHERE id = :e", Db.p("c", creator.id(), "o", org, "e", event));
        attend(attendee, event, "going");
        attend(other, event, "interested");
        String path = "/v1/events/" + event + "/conversation";

        JsonNode conversation = ok(get(path, attendee));
        assertEquals("event", conversation.get("kind").asText());
        assertEquals("Chat gig", conversation.get("title").asText());
        assertEquals("event", conversation.at("/target/kind").asText());
        assertEquals("blr", conversation.at("/target/citySlug").asText());
        String id = conversation.get("id").asText();
        assertEquals(id, ok(get(path, other)).get("id").asText());
        assertEquals(id, ok(get(path, creator)).get("id").asText());
        assertEquals(id, ok(get(path, organizer)).get("id").asText());
        assertEquals(id, ok(get(path, moderator)).get("id").asText());
        expectError(404, "not_found", get(path, stranger));
        expectError(401, "unauthorized", get(path, null));

        send(attendee, id, "who is coming?");
        send(other, id, "me!");
        assertEquals(2, messages(creator, id, "").get("items").size());
        expectError(404, "not_found", get("/v1/conversations/" + id + "/messages", stranger));
        assertEquals(1, find(conversationsOf(attendee), id).get("unreadCount").asInt());

        db.update("DELETE FROM irl.event_attendees WHERE event_id = :e AND user_id = :u", Db.p("e", event, "u", other.id()));
        assertEquals(null, find(conversationsOf(other), id), "losing the attendance closes the chat");
        expectError(404, "not_found", get("/v1/conversations/" + id + "/messages", other));
        expectError(404, "not_found", post("/v1/conversations/" + id + "/messages", other, m("body", "let me back in")));
        assertEquals(0, db.count("SELECT count(*) FROM irl.conversation_members WHERE conversation_id = cast(:c AS uuid) AND user_id = :u AND left_at IS NULL", Db.p("c", id, "u", other.id())));

        db.update("UPDATE irl.events SET status = 'cancelled' WHERE id = :e", Db.p("e", event));
        assertEquals(2, messages(attendee, id, "").get("items").size());
        expectError(409, "conflict", post("/v1/conversations/" + id + "/messages", attendee, m("body", "is it off?")));
        db.update("UPDATE irl.events SET status = 'removed' WHERE id = :e", Db.p("e", event));
        expectError(404, "not_found", get(path, attendee));
    }

    @Test
    void planChatsAreForJoinedMembersAndFollowThePlanState() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        var invitee = newUser("invitee");
        var stranger = newUser("stranger");
        UUID plan = plan(host, "Chat plan");
        joinPlan(plan, member);
        followDirect(invitee, host);
        ok(post("/v1/plans/" + plan + "/invitations", host, m("userIds", List.of(invitee.id()))));
        String path = "/v1/plans/" + plan + "/conversation";

        JsonNode conversation = ok(get(path, member));
        assertEquals("plan", conversation.get("kind").asText());
        assertEquals("Chat plan", conversation.get("title").asText());
        assertEquals("plan", conversation.at("/target/kind").asText());
        String id = conversation.get("id").asText();
        assertEquals(id, ok(get(path, host)).get("id").asText());
        expectError(404, "not_found", get(path, invitee));
        expectError(404, "not_found", get(path, stranger));
        expectError(401, "unauthorized", get(path, null));
        assertEquals(id, ok(get("/v1/plans/" + plan, member)).get("conversationId").asText());
        assertTrue(ok(get("/v1/plans/" + plan, invitee)).get("conversationId").isNull());

        send(member, id, "I'm in");
        send(host, id, "great");
        expectError(404, "not_found", get("/v1/conversations/" + id + "/messages", invitee));
        expectError(404, "not_found", post("/v1/conversations/" + id + "/messages", stranger, m("body", "hi")));

        // finalising posts a system message that nobody can delete
        String option = ok(get("/v1/plans/" + plan, host)).at("/options/0/id").asText();
        ok(post("/v1/plans/" + plan + "/finalize", host, m("optionId", option)));
        JsonNode all = messages(member, id, "").get("items");
        JsonNode system = all.get(all.size() - 1);
        assertEquals("system", system.get("kind").asText());
        assertTrue(system.get("sender").isNull());
        assertTrue(system.get("body").asText().contains("A"));
        expectError(403, "forbidden", delete("/v1/conversations/" + id + "/messages/" + system.get("id").asLong(), host));

        // leaving closes the chat
        expect(204, delete("/v1/plans/" + plan + "/membership", member));
        assertEquals(null, find(conversationsOf(member), id));
        expectError(404, "not_found", get("/v1/conversations/" + id + "/messages", member));
    }

    @Test
    void cancelledAndLongCompletedPlansAreReadOnly() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        UUID cancelled = plan(host, "Cancelled chat");
        joinPlan(cancelled, member);
        String id = ok(get("/v1/plans/" + cancelled + "/conversation", member)).get("id").asText();
        send(member, id, "before cancelling");
        ok(post("/v1/plans/" + cancelled + "/cancel", host, null));
        assertTrue(messages(member, id, "").get("items").size() >= 1);
        expectError(409, "conflict", post("/v1/conversations/" + id + "/messages", member, m("body", "too late")));
        expectError(409, "conflict", post("/v1/conversations/" + id + "/messages", host, m("body", "too late")));

        UUID done = plan(host, "Finished chat");
        joinPlan(done, member);
        String doneChat = ok(get("/v1/plans/" + done + "/conversation", member)).get("id").asText();
        db.update("UPDATE irl.squad_plans SET status = 'completed', closed_at = now() - interval '2 days' WHERE id = :id", Db.p("id", done));
        send(member, doneChat, "still open within a week");
        db.update("UPDATE irl.squad_plans SET closed_at = now() - interval '8 days' WHERE id = :id", Db.p("id", done));
        expectError(409, "conflict", post("/v1/conversations/" + doneChat + "/messages", member, m("body", "a week has passed")));
        assertTrue(messages(member, doneChat, "").get("items").size() >= 1);
    }

    @Test
    void communityChatsAreForActiveMembersAndModeratorsCanRemoveMessages() throws Exception {
        var owner = newUser("owner");
        var member = newUser("member");
        var talker = newUser("talker");
        var outsider = newUser("outsider");
        var banned = newUser("banned");
        UUID community = publishedCommunity(owner, "Chat Club");
        UUID secret = publishedCommunity(owner, "Secret Chat Club", "visibility", "private");
        ok(put("/v1/communities/" + community + "/membership", member, null));
        ok(put("/v1/communities/" + community + "/membership", talker, null));
        ok(put("/v1/communities/" + community + "/membership", banned, null));
        String path = "/v1/communities/" + community + "/conversation";

        JsonNode conversation = ok(get(path, member));
        assertEquals("community", conversation.get("kind").asText());
        assertEquals("Chat Club", conversation.get("title").asText());
        assertEquals("community", conversation.at("/target/kind").asText());
        String id = conversation.get("id").asText();
        assertEquals(id, ok(get(path, owner)).get("id").asText());
        assertEquals(id, ok(get("/v1/communities/" + community, member)).get("conversationId").asText());
        expectError(403, "forbidden", get(path, outsider));
        expectError(404, "not_found", get("/v1/communities/" + secret + "/conversation", outsider));
        expectError(401, "unauthorized", get(path, null));
        expectError(404, "not_found", get("/v1/conversations/" + id + "/messages", outsider));

        long spam = send(talker, id, "buy my stuff").get("id").asLong();
        send(member, id, "hello all");
        expectError(403, "forbidden", delete("/v1/conversations/" + id + "/messages/" + spam, member));
        expect(204, delete("/v1/conversations/" + id + "/messages/" + spam, owner));
        assertTrue(messages(member, id, "").at("/items/0/deleted").asBoolean());

        blockDirect(member, talker);
        send(talker, id, "visible to others");
        JsonNode seenByMember = messages(member, id, "").get("items");
        for (JsonNode item : seenByMember) assertFalse(item.has("sender") && !item.get("sender").isNull() && item.at("/sender/id").asText().equals(talker.id().toString()), "blocked senders are hidden");
        assertEquals(3, messages(owner, id, "").get("items").size());

        expect(204, put("/v1/communities/" + community + "/members/" + banned.id(), owner, m("status", "banned")));
        expectError(404, "not_found", get("/v1/conversations/" + id + "/messages", banned));
        assertEquals(null, find(conversationsOf(banned), id));
        expect(204, delete("/v1/communities/" + community + "/membership", member));
        expectError(404, "not_found", post("/v1/conversations/" + id + "/messages", member, m("body", "left but typing")));
        assertEquals(null, find(conversationsOf(member), id));
    }

    @Test
    void communityModeratorsAndPlanHostsCanRemoveOthersMessages() throws Exception {
        var owner = newUser("owner");
        var mod = newUser("mod");
        var member = newUser("member");
        UUID community = publishedCommunity(owner, "Tidy Club");
        ok(put("/v1/communities/" + community + "/membership", mod, null));
        ok(put("/v1/communities/" + community + "/membership", member, null));
        db.update("UPDATE irl.community_members SET role = 'moderator' WHERE community_id = :c AND user_id = :u", Db.p("c", community, "u", mod.id()));
        String path = "/v1/communities/" + community + "/conversation";
        String chat = ok(get(path, member)).get("id").asText();
        assertFalse(ok(get("/v1/conversations/" + chat, member)).get("canModerate").asBoolean());
        assertTrue(ok(get(path, mod)).get("canModerate").asBoolean());
        long spam = send(member, chat, "spam").get("id").asLong();
        expect(204, delete("/v1/conversations/" + chat + "/messages/" + spam, mod));

        var host = newUser("host");
        var guest = newUser("guest");
        UUID plan = plan(host, "Hosted chat");
        joinPlan(plan, guest);
        String planChat = ok(get("/v1/plans/" + plan + "/conversation", guest)).get("id").asText();
        assertTrue(ok(get("/v1/plans/" + plan + "/conversation", host)).get("canModerate").asBoolean());
        assertTrue(find(conversationsOf(host), planChat).get("canModerate").asBoolean());
        assertFalse(find(conversationsOf(guest), planChat).get("canModerate").asBoolean());
        String base = "/v1/conversations/" + planChat + "/messages/";
        long fromGuest = send(guest, planChat, "from guest").get("id").asLong();
        long fromHost = send(host, planChat, "from host").get("id").asLong();
        expectError(403, "forbidden", delete(base + fromHost, guest));
        expect(204, delete(base + fromGuest, host));

        assertFalse(ok(post("/v1/conversations/dm", host, m("userId", guest.id()))).get("canModerate").asBoolean());

        var fan = newUser("fan");
        var moderator = staff();
        UUID event = insertEvent("Moderated gig", Instant.now().plus(Duration.ofDays(3)));
        attend(fan, event, "going");
        String eventChat = ok(get("/v1/events/" + event + "/conversation", fan)).get("id").asText();
        long rude = send(fan, eventChat, "rude").get("id").asLong();
        assertTrue(ok(get("/v1/events/" + event + "/conversation", moderator)).get("canModerate").asBoolean());
        expect(204, delete("/v1/conversations/" + eventChat + "/messages/" + rude, moderator));
    }

    @Test
    void newMembersStartWithAnEmptyUnreadCount() throws Exception {
        var owner = newUser("owner");
        var early = newUser("early");
        var late = newUser("late");
        UUID community = publishedCommunity(owner, "Late Joiners");
        ok(put("/v1/communities/" + community + "/membership", early, null));
        String id = ok(get("/v1/communities/" + community + "/conversation", early)).get("id").asText();
        for (int i = 0; i < 3; i++) send(owner, id, "history " + i);
        ok(put("/v1/communities/" + community + "/membership", late, null));
        JsonNode opened = ok(get("/v1/communities/" + community + "/conversation", late));
        assertEquals(0, opened.get("unreadCount").asInt(), "what was said before joining is not unread");
        send(owner, id, "fresh");
        assertEquals(1, find(conversationsOf(late), id).get("unreadCount").asInt());
        assertEquals(4, find(conversationsOf(early), id).get("unreadCount").asInt());
    }
}
