package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class EngagementApiTest extends DiscoveryTestSupport {
    private int count(UUID event, String column) {
        return intOf("SELECT " + column + " FROM irl.events WHERE id = :e", "e", event);
    }

    // ------------------------------------------------------------------ save

    @Test
    void savingIsIdempotentAndKeepsTheCounterInStep() throws Exception {
        City city = newCity("sav");
        UUID id = event(city).save();
        TestUser ana = newUser("ana");
        assertEquals(401, call(MockMvcRequestBuilders.put("/v1/events/" + id + "/save"), null, null).status());
        assertEquals(204, put("/v1/events/" + id + "/save", ana, null).status());
        assertEquals(204, put("/v1/events/" + id + "/save", ana, null).status());
        assertEquals(1, count(id, "save_count"));
        assertTrue(get("/v1/events/" + id, ana).json().get("me").get("saved").asBoolean());
        assertEquals(1, get("/v1/events/" + id, null).json().get("saveCount").asInt());
        assertEquals(204, delete("/v1/events/" + id + "/save", ana).status());
        assertEquals(204, delete("/v1/events/" + id + "/save", ana).status());
        assertEquals(0, count(id, "save_count"));
        assertFalse(get("/v1/events/" + id, ana).json().get("me").get("saved").asBoolean());
    }

    @Test
    void onlyVisibleUpcomingEventsCanBeSaved() throws Exception {
        City city = newCity("sav2");
        TestUser ana = newUser("ana");
        TestUser author = newUser("author");
        UUID pending = event(city).status("pending_review").by(author).save();
        UUID done = event(city).status("completed").at(Instant.now().minus(Duration.ofDays(2))).save();
        UUID blockedAuthors = event(city).by(author).save();
        block(author, ana);
        assertEquals(404, put("/v1/events/" + pending + "/save", ana, null).status());
        assertEquals(409, put("/v1/events/" + done + "/save", ana, null).status());
        assertEquals(404, put("/v1/events/" + blockedAuthors + "/save", ana, null).status());
        assertEquals(404, put("/v1/events/" + UUID.randomUUID() + "/save", ana, null).status());
    }

    // ------------------------------------------------------------------ attendance

    @Test
    void attendanceMovesBetweenInterestedAndGoingAndCountsStayConsistent() throws Exception {
        City city = newCity("att");
        UUID id = event(city).save();
        TestUser ana = newUser("ana");
        assertEquals(400, put("/v1/events/" + id + "/attendance", ana, map("status", "maybe")).status());
        assertEquals(204, put("/v1/events/" + id + "/attendance", ana, map("status", "interested")).status());
        assertEquals(1, count(id, "interested_count"));
        assertEquals(204, put("/v1/events/" + id + "/attendance", ana, map("status", "interested")).status());
        assertEquals(1, count(id, "interested_count"));
        assertEquals(204, put("/v1/events/" + id + "/attendance", ana, map("status", "going")).status());
        assertEquals(0, count(id, "interested_count"));
        assertEquals(1, count(id, "going_count"));
        assertEquals("going", get("/v1/events/" + id, ana).json().get("me").get("attendance").asText());
        assertEquals(204, delete("/v1/events/" + id + "/attendance", ana).status());
        assertEquals(204, delete("/v1/events/" + id + "/attendance", ana).status());
        assertEquals(0, count(id, "going_count"));
        assertTrue(get("/v1/events/" + id, ana).json().get("me").get("attendance").isNull());
    }

    @Test
    void firstActionIsRecordedForReferredUsers() throws Exception {
        City city = newCity("grow");
        UUID id = event(city).save();
        TestUser referrer = newUser("referrer");
        TestUser referee = newUser("referee");
        db.update("INSERT INTO irl.referral_signups (referee_id, referrer_id, code) VALUES (:a, :b, 'ABCDEFGH')", Db.p("a", referee.id(), "b", referrer.id()));
        assertEquals(204, put("/v1/events/" + id + "/attendance", referee, map("status", "going")).status());
        assertEquals("event_going", db.value("SELECT first_action FROM irl.referral_signups WHERE referee_id = :u", Db.p("u", referee.id()), String.class));
    }

    @Test
    void countersStayExactUnderConcurrentSavesAndAttendance() throws Exception {
        City city = newCity("conc");
        UUID id = event(city).save();
        int people = 24;
        List<TestUser> users = new ArrayList<>();
        for (int i = 0; i < people; i++) users.add(newUser("u" + i));
        ExecutorService pool = Executors.newFixedThreadPool(8);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        for (int i = 0; i < people; i++) {
            TestUser u = users.get(i);
            int n = i;
            Callable<Integer> task = () -> {
                start.await();
                int bad = 0;
                if (put("/v1/events/" + id + "/save", u, null).status() != 204) bad++;
                if (put("/v1/events/" + id + "/save", u, null).status() != 204) bad++;
                String status = n % 3 == 0 ? "going" : "interested";
                if (put("/v1/events/" + id + "/attendance", u, map("status", status)).status() != 204) bad++;
                if (n % 4 == 0 && put("/v1/events/" + id + "/attendance", u, map("status", "going")).status() != 204) bad++;
                if (n % 5 == 0 && delete("/v1/events/" + id + "/save", u).status() != 204) bad++;
                return bad;
            };
            results.add(pool.submit(task));
        }
        start.countDown();
        for (Future<Integer> f : results) assertEquals(0, f.get());
        pool.shutdown();
        assertEquals(intOf("SELECT count(*) FROM irl.event_saves WHERE event_id = :e", "e", id), count(id, "save_count"));
        assertEquals(intOf("SELECT count(*) FROM irl.event_attendees WHERE event_id = :e AND status = 'going'", "e", id), count(id, "going_count"));
        assertEquals(intOf("SELECT count(*) FROM irl.event_attendees WHERE event_id = :e AND status = 'interested'", "e", id), count(id, "interested_count"));
        assertEquals(people, count(id, "going_count") + count(id, "interested_count"));
        assertTrue(count(id, "going_count") > 0 && count(id, "interested_count") > 0);
    }

    // ------------------------------------------------------------------ share

    @Test
    void sharingCountsAndReturnsTheCanonicalUrlEvenForAnonymousCallers() throws Exception {
        City city = newCity("shr");
        UUID id = event(city).save();
        String slug = db.value("SELECT slug FROM irl.events WHERE id = :e", Db.p("e", id), String.class);
        var anonymous = post("/v1/events/" + id + "/share", null, map("channel", "whatsapp"));
        assertEquals(200, anonymous.status(), anonymous.body());
        assertEquals("http://localhost:3000/" + city.slug() + "/events/" + slug, anonymous.json().get("url").asText());
        TestUser ana = newUser("ana");
        assertEquals(200, post("/v1/events/" + id + "/share", ana, map("channel", "copy_link")).status());
        assertEquals(2, count(id, "share_count"));
        assertEquals(400, post("/v1/events/" + id + "/share", ana, map("channel", "carrier-pigeon")).status());
        assertEquals(1, intOf("SELECT count(*) FROM irl.event_shares WHERE event_id = :e AND user_id = :u", "e", id, "u", ana.id()));
    }

    @Test
    void sharesFromOneCallerAreCappedPerHourButStillReturnTheLink() throws Exception {
        City city = newCity("shr2");
        UUID id = event(city).save();
        TestUser ana = newUser("ana");
        for (int i = 0; i < 25; i++) assertEquals(200, post("/v1/events/" + id + "/share", ana, map("channel", "native")).status());
        assertEquals(20, count(id, "share_count"));
    }

    @Test
    void hiddenEventsCannotBeShared() throws Exception {
        City city = newCity("shr3");
        UUID pending = event(city).status("pending_review").save();
        assertEquals(404, post("/v1/events/" + pending + "/share", null, map("channel", "native")).status());
    }

    // ------------------------------------------------------------------ comments

    @Test
    void commentsAreCreatedRepliedToAndDeletedByAuthorOrTeam() throws Exception {
        City city = newCity("com");
        TestUser host = newUser("host");
        UUID org = organizer(host, "Verified", true);
        UUID id = event(city).organizer(org).save();
        TestUser ana = newUser("ana");
        TestUser bob = newUser("bob");
        assertEquals(401, post("/v1/events/" + id + "/comments", null, map("body", "hi")).status());
        assertEquals(400, post("/v1/events/" + id + "/comments", ana, map("body", "   ")).status());
        var first = post("/v1/events/" + id + "/comments", ana, map("body", "See you there!"));
        assertEquals(201, first.status(), first.body());
        String firstId = first.json().get("id").asText();
        var reply = post("/v1/events/" + id + "/comments", bob, map("body", "Same here", "parentId", firstId));
        assertEquals(201, reply.status());
        var nested = post("/v1/events/" + id + "/comments", ana, map("body", "Nice", "parentId", reply.json().get("id").asText()));
        assertEquals(firstId, nested.json().get("parentId").asText(), "replies are flattened to one level");
        assertEquals(3, count(id, "comment_count"));
        JsonNode list = get("/v1/events/" + id + "/comments", null).json();
        assertEquals(3, list.get("items").size());
        assertFalse(list.get("items").get(0).get("canDelete").asBoolean());
        assertTrue(get("/v1/events/" + id + "/comments", ana).json().get("items").get(0).get("canDelete").asBoolean());
        assertTrue(get("/v1/events/" + id + "/comments", host).json().get("items").get(0).get("canDelete").asBoolean(), "team members can remove any comment");
        assertEquals(403, delete("/v1/events/" + id + "/comments/" + firstId, bob).status());
        assertEquals(204, delete("/v1/events/" + id + "/comments/" + firstId, ana).status());
        assertEquals(2, count(id, "comment_count"));
        assertEquals(404, delete("/v1/events/" + id + "/comments/" + firstId, ana).status());
        assertEquals(204, delete("/v1/events/" + id + "/comments/" + reply.json().get("id").asText(), host).status());
        assertEquals(1, count(id, "comment_count"));
        assertEquals(400, post("/v1/events/" + id + "/comments", ana, map("body", "orphan", "parentId", UUID.randomUUID())).status());
    }

    @Test
    void commentsFromBlockedPeopleAreHiddenAndPagesDoNotOverlap() throws Exception {
        City city = newCity("com2");
        UUID id = event(city).save();
        TestUser viewer = newUser("viewer");
        TestUser troll = newUser("troll");
        TestUser ana = newUser("ana");
        for (int i = 0; i < 5; i++) assertEquals(201, post("/v1/events/" + id + "/comments", ana, map("body", "comment " + i)).status());
        assertEquals(201, post("/v1/events/" + id + "/comments", troll, map("body", "rude")).status());
        block(viewer, troll);
        JsonNode page1 = get("/v1/events/" + id + "/comments?limit=2", viewer).json();
        assertEquals(2, page1.get("items").size());
        assertNotNull(page1.get("nextCursor").asText());
        JsonNode page2 = get("/v1/events/" + id + "/comments?limit=2&cursor=" + page1.get("nextCursor").asText(), viewer).json();
        JsonNode page3 = get("/v1/events/" + id + "/comments?limit=2&cursor=" + page2.get("nextCursor").asText(), viewer).json();
        List<String> all = new ArrayList<>(texts(page1.get("items"), "id"));
        all.addAll(texts(page2.get("items"), "id"));
        all.addAll(texts(page3.get("items"), "id"));
        assertEquals(5, all.size());
        assertEquals(5, all.stream().distinct().count());
        assertTrue(page3.get("nextCursor").isNull());
        assertEquals(400, get("/v1/events/" + id + "/comments?cursor=garbage", viewer).status());
    }

    @Test
    void commentingIsRateLimited() throws Exception {
        City city = newCity("com3");
        UUID id = event(city).save();
        TestUser ana = newUser("ana");
        for (int i = 0; i < 30; i++) assertEquals(201, post("/v1/events/" + id + "/comments", ana, map("body", "c" + i)).status());
        assertEquals(429, post("/v1/events/" + id + "/comments", ana, map("body", "one too many")).status());
    }

    // ------------------------------------------------------------------ invite

    @Test
    void invitesGoOnlyToFollowersAndNotifyThem() throws Exception {
        City city = newCity("inv");
        UUID id = event(city).save();
        TestUser ana = newUser("ana");
        TestUser follower = newUser("follower");
        TestUser second = newUser("second");
        TestUser followed = newUser("followed");
        TestUser stranger = newUser("stranger");
        follow(follower, ana);
        follow(second, ana);
        follow(ana, followed);
        var ok = post("/v1/events/" + id + "/invite", ana, map("userIds", List.of(follower.id(), second.id())));
        assertEquals(204, ok.status(), ok.body());
        assertEquals(1, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'invitation'", "u", follower.id()));
        assertEquals(1, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'invitation'", "u", second.id()));
        assertEquals(2, intOf("SELECT count(*) FROM irl.invitations WHERE event_id = :e AND inviter_id = :u", "e", id, "u", ana.id()));
        assertEquals(204, post("/v1/events/" + id + "/invite", ana, map("userIds", List.of(follower.id()))).status(), "inviting again is harmless");
        assertEquals(1, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'invitation'", "u", follower.id()), "no second notification");
        assertEquals(400, post("/v1/events/" + id + "/invite", ana, map("userIds", List.of(followed.id()))).status(), "following someone is not enough to message them");
        var rejected = post("/v1/events/" + id + "/invite", ana, map("userIds", List.of(stranger.id())));
        assertEquals(400, rejected.status());
        assertTrue(rejected.json().get("error").get("fields").has("userIds"));
        assertEquals(400, post("/v1/events/" + id + "/invite", ana, map("userIds", List.of())).status());
        assertEquals(401, post("/v1/events/" + id + "/invite", null, map("userIds", List.of(follower.id()))).status());
    }

    @Test
    void inviteLimitsAndBlocks() throws Exception {
        City city = newCity("inv2");
        UUID id = event(city).save();
        TestUser ana = newUser("ana");
        List<UUID> many = new ArrayList<>();
        for (int i = 0; i < 21; i++) {
            TestUser u = newUser("p" + i);
            follow(u, ana);
            many.add(u.id());
        }
        assertEquals(400, post("/v1/events/" + id + "/invite", ana, map("userIds", many)).status());
        assertEquals(204, post("/v1/events/" + id + "/invite", ana, map("userIds", many.subList(0, 20))).status());
        TestUser blocker = newUser("blocker");
        follow(blocker, ana);
        block(blocker, ana);
        assertEquals(403, post("/v1/events/" + id + "/invite", ana, map("userIds", List.of(blocker.id()))).status());
        UUID pending = event(city).status("pending_review").by(ana).save();
        assertEquals(409, post("/v1/events/" + pending + "/invite", ana, map("userIds", many.subList(0, 1))).status());
    }

    // ------------------------------------------------------------------ attendees

    @Test
    void attendeeListsHonourVisibilityAndShowFollowedPeopleFirst() throws Exception {
        City city = newCity("who");
        UUID id = event(city).save();
        TestUser viewer = newUser("viewer");
        TestUser publicOne = newUser("publicone");
        TestUser followersOnly = newUser("followersonly");
        TestUser privateOne = newUser("privateone");
        TestUser followedPal = newUser("followedpal");
        TestUser blocked = newUser("blocked");
        for (TestUser u : List.of(publicOne, followersOnly, privateOne, followedPal, blocked)) attend(id, u, "going");
        setProfile(publicOne, "public", "public");
        setProfile(followersOnly, "public", "followers");
        setProfile(privateOne, "public", "private");
        setProfile(followedPal, "public", "followers");
        friends(viewer, followedPal);
        friends(viewer, followersOnly);
        TestUser oneWay = newUser("oneway");
        attend(id, oneWay, "going");
        setProfile(oneWay, "public", "followers");
        follow(viewer, oneWay);
        setProfile(blocked, "public", "public");
        block(blocked, viewer);
        // anonymous: only public activity (blocks only matter for signed-in viewers)
        List<String> anonymous = texts(get("/v1/events/" + id + "/attendees", null).json().get("items"), "id");
        assertEquals(2, anonymous.size(), "only the two people with public activity (the block is between the viewer and one of them)");
        assertTrue(anonymous.contains(publicOne.id().toString()) && anonymous.contains(blocked.id().toString()));
        // a stranger signed in without follows sees the same
        List<String> asViewer = texts(get("/v1/events/" + id + "/attendees", viewer).json().get("items"), "id");
        assertEquals(3, asViewer.size());
        assertTrue(asViewer.contains(publicOne.id().toString()) && asViewer.contains(followersOnly.id().toString()) && asViewer.contains(followedPal.id().toString()));
        assertFalse(asViewer.contains(privateOne.id().toString()));
        assertFalse(asViewer.contains(blocked.id().toString()));
        assertFalse(asViewer.contains(oneWay.id().toString()), "following someone does not reveal where they will be");
        assertTrue(List.of(followersOnly.id().toString(), followedPal.id().toString()).contains(asViewer.get(0)), "people you follow come first");
        // the totals still count everybody
        assertEquals(6, get("/v1/events/" + id, null).json().get("goingCount").asInt());
        // self always sees self even when private
        assertTrue(texts(get("/v1/events/" + id + "/attendees", privateOne).json().get("items"), "id").contains(privateOne.id().toString()));
        assertEquals(400, get("/v1/events/" + id + "/attendees?status=maybe", null).status());
        assertEquals(0, get("/v1/events/" + id + "/attendees?status=interested", viewer).json().get("items").size());
    }

    @Test
    void attendeePagesAreStableAndBounded() throws Exception {
        City city = newCity("who2");
        UUID id = event(city).save();
        for (int i = 0; i < 7; i++) {
            TestUser u = newUser("a" + i);
            setProfile(u, "public", "public");
            attend(id, u, i % 2 == 0 ? "going" : "interested");
        }
        List<String> all = new ArrayList<>();
        String cursor = null;
        int pages = 0;
        do {
            JsonNode page = get("/v1/events/" + id + "/attendees?limit=3" + (cursor == null ? "" : "&cursor=" + cursor), null).json();
            all.addAll(texts(page.get("items"), "id"));
            cursor = page.get("nextCursor").isNull() ? null : page.get("nextCursor").asText();
            pages++;
        } while (cursor != null && pages < 10);
        assertEquals(7, all.size());
        assertEquals(7, all.stream().distinct().count());
        assertEquals(3, pages);
        assertEquals(7, get("/v1/events/" + id + "/attendees?limit=500", null).json().get("items").size());
    }

    private static List<String> sorted(List<String> values) {
        List<String> copy = new ArrayList<>(values);
        java.util.Collections.sort(copy);
        return copy;
    }

    // ------------------------------------------------------------------ my lists

    @Test
    void mySavedListIsNewestFirstAndSkipsHiddenEvents() throws Exception {
        City city = newCity("mine");
        TestUser ana = newUser("ana");
        UUID a = event(city).title("First " + Text.random("abc", 5)).save();
        UUID b = event(city).save();
        UUID c = event(city).save();
        for (UUID e : List.of(a, b, c)) {
            assertEquals(204, put("/v1/events/" + e + "/save", ana, null).status());
            Thread.sleep(15);
        }
        db.update("UPDATE irl.events SET status = 'removed' WHERE id = :e", Db.p("e", b));
        JsonNode page = get("/v1/me/saved?limit=1", ana).json();
        assertEquals(c.toString(), page.get("items").get(0).get("id").asText());
        JsonNode next = get("/v1/me/saved?limit=5&cursor=" + page.get("nextCursor").asText(), ana).json();
        assertEquals(List.of(a.toString()), texts(next.get("items"), "id"));
        assertEquals(401, get("/v1/me/saved", null).status());
        assertEquals("private, no-store", get("/v1/me/saved", ana).header("Cache-Control"));
    }

    @Test
    void myEventsFilterByStatusAndWhen() throws Exception {
        City city = newCity("mine2");
        TestUser ana = newUser("ana");
        UUID soonGoing = event(city).at(Instant.now().plus(Duration.ofDays(1))).save();
        UUID laterInterested = event(city).at(Instant.now().plus(Duration.ofDays(3))).save();
        UUID pastGoing = event(city).status("completed").at(Instant.now().minus(Duration.ofDays(3))).save();
        attend(soonGoing, ana, "going");
        attend(laterInterested, ana, "interested");
        attend(pastGoing, ana, "going");
        assertEquals(List.of(soonGoing.toString(), laterInterested.toString()), texts(get("/v1/me/events?when=upcoming", ana).json().get("items"), "id"));
        assertEquals(List.of(soonGoing.toString()), texts(get("/v1/me/events?status=going&when=upcoming", ana).json().get("items"), "id"));
        assertEquals(List.of(pastGoing.toString()), texts(get("/v1/me/events?when=past", ana).json().get("items"), "id"));
        assertEquals(400, get("/v1/me/events?status=nope", ana).status());
        assertEquals(400, get("/v1/me/events?when=never", ana).status());
    }
}
