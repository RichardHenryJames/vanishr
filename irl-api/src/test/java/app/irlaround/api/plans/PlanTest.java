package app.irlaround.api.plans;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import app.irlaround.api.common.Db;
import app.irlaround.api.social.SocialTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PlanTest extends SocialTest {
    @Autowired PlanService planService;
    @Autowired app.irlaround.api.spi.Spi.PlanCards planCards;

    private static String in(int days) {
        return Instant.now().plus(Duration.ofDays(days)).toString();
    }

    private JsonNode createPlan(TestUser host, String title, String... options) throws Exception {
        List<Object> list = new ArrayList<>();
        for (String option : options) list.add(m("title", "Option " + option));
        return ok(post("/v1/plans", host, m("title", title, "options", list)));
    }

    private UUID id(JsonNode node) {
        return UUID.fromString(node.get("id").asText());
    }

    private String option(JsonNode plan, int index) {
        return plan.at("/options/" + index + "/id").asText();
    }

    private JsonNode join(UUID plan, TestUser user) throws Exception {
        String token = db.value("SELECT share_token FROM irl.squad_plans WHERE id = :id", Db.p("id", plan), String.class);
        return ok(post("/v1/plans/shared/" + token + "/join", user, null));
    }

    private String planStatus(UUID plan) {
        return db.value("SELECT status FROM irl.squad_plans WHERE id = :id", Db.p("id", plan), String.class);
    }

    private long joined(UUID plan) {
        return db.count("SELECT count(*) FROM irl.squad_plan_members WHERE plan_id = :id AND status = 'joined'", Db.p("id", plan));
    }

    // ------------------------------------------------------------------ create and read

    @Test
    void createsAPlanWithOptionsHostAndShareLink() throws Exception {
        var host = newUser("host");
        UUID venue = insertVenue("Toit");
        UUID event = insertEvent("Comedy night", Instant.now().plus(Duration.ofDays(3)));
        JsonNode plan = ok(post("/v1/plans", host, m("title", "  Saturday plan  ", "description", "Dinner then a show", "timeLabel", "Saturday evening",
                "maxMembers", 6, "options", List.of(m("title", "Toit", "venueId", venue, "note", "Craft beer"), m("eventId", event), m("title", "Cubbon Park walk")))));
        assertEquals("Saturday plan", plan.get("title").asText());
        assertEquals("voting", plan.get("status").asText());
        assertEquals(1, plan.get("memberCount").asInt());
        assertEquals(3, plan.get("optionCount").asInt());
        assertEquals("host", plan.at("/me/role").asText());
        assertEquals("joined", plan.at("/me/status").asText());
        assertEquals(host.id().toString(), plan.at("/host/id").asText());
        assertEquals("link", plan.get("joinPolicy").asText());
        assertEquals(6, plan.get("maxMembers").asInt());
        assertEquals("Craft beer", plan.at("/options/0/note").asText());
        assertEquals("Toit", plan.at("/options/0/venue/name").asText());
        assertEquals(venue.toString(), plan.at("/options/0/venue/id").asText());
        assertEquals("Comedy night", plan.at("/options/1/title").asText(), "an option with only an event takes its title from it");
        assertEquals("Comedy night", plan.at("/options/1/event/title").asText());
        assertEquals(0, plan.at("/options/0/votes").asInt());
        assertEquals(host.id().toString(), plan.at("/members/0/user/id").asText());
        assertEquals("blr", plan.at("/city/slug").asText());
        assertEquals("Asia/Kolkata", plan.get("timeZone").asText());
        String token = db.value("SELECT share_token FROM irl.squad_plans WHERE id = :id", Db.p("id", id(plan)), String.class);
        assertTrue(token.length() >= 22 && token.matches("[A-Za-z0-9_-]+"), "at least 128 random bits, url safe");
        assertTrue(plan.get("shareUrl").asText().endsWith("/p/" + token));
        assertTrue(plan.get("conversationId").isNull());
        assertEquals("host", db.value("SELECT role FROM irl.squad_plan_members WHERE plan_id = :p AND user_id = :u", Db.p("p", id(plan), "u", host.id()), String.class));
    }

    @Test
    void createValidatesInput() throws Exception {
        var host = newUser("host");
        UUID event = insertEvent("Gig", Instant.now().plus(Duration.ofDays(3)));
        expectError(400, "validation_failed", post("/v1/plans", host, m("title", "ab")));
        assertTrue(post("/v1/plans", host, m("title", " ")).json().at("/error/fields").has("title"));
        assertTrue(post("/v1/plans", host, m("title", "x".repeat(101))).json().at("/error/fields").has("title"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "maxMembers", 1)).json().at("/error/fields").has("maxMembers"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "maxMembers", 101)).json().at("/error/fields").has("maxMembers"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "joinPolicy", "open")).json().at("/error/fields").has("joinPolicy"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "timeLabel", "x".repeat(61))).json().at("/error/fields").has("timeLabel"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "startsAt", Instant.now().minus(Duration.ofDays(1)).toString())).json().at("/error/fields").has("startsAt"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "startsAt", in(3), "endsAt", in(2))).json().at("/error/fields").has("endsAt"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "votingClosesAt", Instant.now().minusSeconds(60).toString())).json().at("/error/fields").has("votingClosesAt"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "startsAt", in(2), "votingClosesAt", in(3))).json().at("/error/fields").has("votingClosesAt"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "cityId", UUID.randomUUID())).json().at("/error/fields").has("cityId"));
        List<Object> nine = new ArrayList<>();
        for (int i = 0; i < 9; i++) nine.add(m("title", "Option " + i));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "options", nine)).json().at("/error/fields").has("options"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "options", List.of(m("note", "no title")))).json().at("/error/fields").has("options[0].title"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "options", List.of(m("title", "Ok", "eventId", UUID.randomUUID())))).json().at("/error/fields").has("options[0].eventId"));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "options", List.of(m("title", "Ok", "venueId", UUID.randomUUID())))).json().at("/error/fields").has("options[0].venueId"));
        db.update("UPDATE irl.events SET status = 'removed' WHERE id = :id", Db.p("id", event));
        assertTrue(post("/v1/plans", host, m("title", "Fine title", "options", List.of(m("eventId", event)))).json().at("/error/fields").has("options[0].eventId"), "hidden events can't be options");
        expectError(400, "validation_failed", post("/v1/plans", host, m("title", "Fine title", "surprise", true)));
        expectError(401, "unauthorized", post("/v1/plans", null, m("title", "Fine title")));
        assertEquals(0, db.count("SELECT count(*) FROM irl.squad_plans WHERE creator_id = :u", Db.p("u", host.id())));
    }

    @Test
    void createIsIdempotentAndCapsOpenPlans() throws Exception {
        var host = newUser("host");
        var body = m("title", "Weekend away");
        var first = call(MockMvcRequestBuilders.post("/v1/plans").header("Idempotency-Key", "plan-key-0001"), host, body);
        var replay = call(MockMvcRequestBuilders.post("/v1/plans").header("Idempotency-Key", "plan-key-0001"), host, body);
        assertEquals(201, first.status(), first.body());
        assertEquals(first.json().get("id").asText(), replay.json().get("id").asText());
        assertEquals(1, db.count("SELECT count(*) FROM irl.squad_plans WHERE creator_id = :u", Db.p("u", host.id())));
        assertEquals(201, post("/v1/plans", host, m("title", "Quick double")).status());
        expectError(409, "duplicate", post("/v1/plans", host, m("title", "Quick double")));

        for (int i = 0; i < 8; i++) ok(post("/v1/plans", host, m("title", "Plan number " + i)));
        expectError(409, "conflict", post("/v1/plans", host, m("title", "One too many")));
        UUID cancelled = id(first.json());
        ok(post("/v1/plans/" + cancelled + "/cancel", host, null));
        ok(post("/v1/plans", host, m("title", "Fits after cancelling")));
    }

    @Test
    void membersInviteesAndStrangersSeeDifferentThings() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        var invitee = newUser("invitee");
        var stranger = newUser("stranger");
        JsonNode plan = createPlan(host, "Trek weekend", "Nandi Hills", "Savandurga");
        UUID id = id(plan);
        join(id, member);
        followDirect(invitee, host);
        ok(post("/v1/plans/" + id + "/invitations", host, m("userIds", List.of(invitee.id()))));

        JsonNode asMember = ok(get("/v1/plans/" + id, member));
        assertEquals("member", asMember.at("/me/role").asText());
        assertTrue(asMember.hasNonNull("shareUrl"));
        assertEquals(3, asMember.get("members").size(), "host, member and the invited person");
        JsonNode asInvitee = ok(get("/v1/plans/" + id, invitee));
        assertEquals("invited", asInvitee.at("/me/status").asText());
        assertTrue(asInvitee.get("shareUrl").isNull());
        assertEquals(1, asInvitee.get("members").size(), "invitees only see the host");
        assertEquals(2, asInvitee.get("memberCount").asInt());
        assertEquals(0, asInvitee.at("/options/0/voters").size());
        expectError(404, "not_found", get("/v1/plans/" + id, stranger));
        expectError(404, "not_found", get("/v1/plans/" + UUID.randomUUID(), host));
        expectError(401, "unauthorized", get("/v1/plans/" + id, null));
        expectError(400, "validation_failed", get("/v1/plans/not-a-uuid", host));
    }

    @Test
    void plansCarryTheirCitysTimeZone() throws Exception {
        var host = newUser("host");
        JsonNode plan = createPlan(host, "Far away plan", "Pub");
        UUID id = id(plan);
        UUID city = UUID.randomUUID();
        db.update("INSERT INTO irl.countries (code, names, currency, default_timezone) VALUES ('GB', '{\"en\": \"United Kingdom\"}', 'GBP', 'Europe/London') "
                + "ON CONFLICT DO NOTHING", Db.p());
        db.update("INSERT INTO irl.cities (id, slug, name, country_code, timezone, currency, center, status) VALUES (:id, :slug, 'Zone city', 'GB', 'Europe/London', 'GBP', "
                        + "ST_SetSRID(ST_MakePoint(-0.12, 51.5), 4326)::geography, 'hidden')",
                Db.p("id", city, "slug", "tz-" + city.toString().substring(0, 8)));
        db.update("UPDATE irl.squad_plans SET city_id = :c WHERE id = :id", Db.p("c", city, "id", id));
        assertEquals("Europe/London", ok(get("/v1/plans/" + id, host)).get("timeZone").asText());
        assertEquals("Europe/London", ok(get("/v1/me/plans", host)).at("/items/0/timeZone").asText());
        String token = db.value("SELECT share_token FROM irl.squad_plans WHERE id = :id", Db.p("id", id), String.class);
        assertEquals("Europe/London", ok(get("/v1/plans/shared/" + token, null)).get("timeZone").asText());
        db.update("UPDATE irl.squad_plans SET city_id = NULL WHERE id = :id", Db.p("id", id));
        assertTrue(ok(get("/v1/plans/" + id, host)).get("timeZone").isNull());
    }

    // ------------------------------------------------------------------ patch

    @Test
    void hostEditsWhileVoting() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        JsonNode plan = createPlan(host, "Editable plan", "One", "Two");
        UUID id = id(plan);
        join(id, member);
        String path = "/v1/plans/" + id;
        JsonNode updated = ok(patch(path, host, m("title", "Renamed plan", "description", "Details", "timeLabel", "Sunday brunch", "joinPolicy", "invited_only",
                "maxMembers", 4, "startsAt", in(5), "endsAt", in(6), "votingClosesAt", in(2))));
        assertEquals("Renamed plan", updated.get("title").asText());
        assertEquals("invited_only", updated.get("joinPolicy").asText());
        assertEquals("link", ok(patch(path, host, m("joinPolicy", "link"))).get("joinPolicy").asText());
        assertEquals(4, updated.get("maxMembers").asInt());
        assertFalse(updated.get("votingClosesAt").isNull());
        assertTrue(ok(patch(path, host, m("description", null, "votingClosesAt", null))).get("description").isNull());
        assertTrue(ok(get(path, host)).get("votingClosesAt").isNull());
        expectError(403, "forbidden", patch(path, member, m("title", "Hijack")));
        expectError(404, "not_found", patch(path, newUser("stranger"), m("title", "Hijack")));
        expectError(401, "unauthorized", patch(path, null, m("title", "Hijack")));
        expectError(400, "validation_failed", patch(path, host, m("title", "x")));
        expectError(400, "validation_failed", patch(path, host, m("maxMembers", 1)));
        expectError(400, "validation_failed", patch(path, host, m("maxMembers", "many")));
        expectError(400, "validation_failed", patch(path, host, m("joinPolicy", "anyone")));
        expectError(400, "validation_failed", patch(path, host, m("status", "finalized")));
        expectError(400, "validation_failed", patch(path, host, m("startsAt", "tomorrow")));
        expectError(400, "validation_failed", patch(path, host, m("startsAt", in(3), "votingClosesAt", in(4))));
        expectError(400, "validation_failed", patch(path, host, m()));
        join(id, newUser("third"));
        expectError(400, "validation_failed", patch(path, host, m("maxMembers", 2)));
        ok(post(path + "/finalize", host, m("optionId", option(plan, 0))));
        expectError(409, "conflict", patch(path, host, m("title", "Too late")));
    }

    // ------------------------------------------------------------------ options

    @Test
    void membersAddOptionsWhileVotingUpToEight() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        var invitee = newUser("invitee");
        UUID venue = insertVenue("Cubbon Park");
        JsonNode plan = createPlan(host, "Option party", "First");
        UUID id = id(plan);
        join(id, member);
        followDirect(invitee, host);
        ok(post("/v1/plans/" + id + "/invitations", host, m("userIds", List.of(invitee.id()))));
        String path = "/v1/plans/" + id + "/options";

        JsonNode added = ok(post(path, member, m("title", "Second", "note", "Member's idea")));
        assertEquals(2, added.get("options").size());
        assertEquals("Second", added.at("/options/1/title").asText());
        assertEquals("Cubbon Park", ok(post(path, member, m("venueId", venue))).at("/options/2/title").asText());
        expectError(403, "forbidden", post(path, invitee, m("title", "Not yet")));
        expectError(404, "not_found", post(path, newUser("stranger"), m("title", "Nope")));
        expectError(401, "unauthorized", post(path, null, m("title", "Nope")));
        expectError(400, "validation_failed", post(path, member, m("note", "no title")));
        expectError(400, "validation_failed", post(path, member, m("title", "Ghost event", "eventId", UUID.randomUUID())));
        for (int i = 3; i < 8; i++) ok(post(path, member, m("title", "Option " + i)));
        expectError(409, "conflict", post(path, host, m("title", "Ninth")));
        assertEquals(8, db.count("SELECT count(*) FROM irl.squad_plan_options WHERE plan_id = :p", Db.p("p", id)));
    }

    @Test
    void removingAnOptionDeletesItsVotesAndIsLimitedToTheHostOrCreator() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        var other = newUser("other");
        JsonNode plan = createPlan(host, "Prune the list", "Keep", "Drop");
        UUID id = id(plan);
        join(id, member);
        join(id, other);
        JsonNode withMine = ok(post("/v1/plans/" + id + "/options", member, m("title", "Member's option")));
        String keep = option(plan, 0);
        String drop = option(plan, 1);
        String mine = option(withMine, 2);
        ok(put("/v1/plans/" + id + "/votes", host, m("optionIds", List.of(keep, drop))));
        ok(put("/v1/plans/" + id + "/votes", other, m("optionIds", List.of(drop, mine))));

        expectError(403, "forbidden", delete("/v1/plans/" + id + "/options/" + drop, member));
        expectError(403, "forbidden", delete("/v1/plans/" + id + "/options/" + keep, other));
        JsonNode afterDrop = ok(delete("/v1/plans/" + id + "/options/" + drop, host));
        assertEquals(2, afterDrop.get("options").size());
        assertEquals(0, db.count("SELECT count(*) FROM irl.squad_plan_votes WHERE option_id = cast(:o AS uuid)", Db.p("o", drop)));
        assertEquals(1, db.count("SELECT count(*) FROM irl.squad_plan_votes WHERE plan_id = :p AND user_id = :u", Db.p("p", id, "u", host.id())));
        ok(delete("/v1/plans/" + id + "/options/" + mine, member));
        expectError(404, "not_found", delete("/v1/plans/" + id + "/options/" + mine, member));
        expectError(404, "not_found", delete("/v1/plans/" + id + "/options/" + UUID.randomUUID(), host));
        expectError(404, "not_found", delete("/v1/plans/" + id + "/options/" + keep, newUser("stranger")));
        ok(post("/v1/plans/" + id + "/finalize", host, m("optionId", keep)));
        expectError(409, "conflict", delete("/v1/plans/" + id + "/options/" + keep, host));
        expectError(409, "conflict", post("/v1/plans/" + id + "/options", host, m("title", "Late addition")));
    }

    @Test
    void optionsSayWhoAddedThemAndCreatorsCanRemoveThemWhileVotingIsOpen() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        var invitee = newUser("invitee");
        JsonNode plan = createPlan(host, "Who added what", "Cafe");
        UUID id = id(plan);
        assertEquals(host.id().toString(), plan.at("/options/0/createdBy").asText());
        join(id, member);
        followDirect(invitee, host);
        ok(post("/v1/plans/" + id + "/invitations", host, m("userIds", List.of(invitee.id()))));
        ok(post("/v1/plans/" + id + "/options", member, m("title", "Lake walk")));
        JsonNode seen = ok(post("/v1/plans/" + id + "/options", member, m("title", "Bookshop")));
        assertEquals(member.id().toString(), seen.at("/options/1/createdBy").asText());
        assertTrue(ok(get("/v1/plans/" + id, invitee)).at("/options/1/createdBy").isNull());

        ok(delete("/v1/plans/" + id + "/options/" + option(seen, 1), member));
        db.update("UPDATE irl.squad_plans SET voting_closes_at = now() - interval '1 minute' WHERE id = :id", Db.p("id", id));
        expectError(409, "conflict", delete("/v1/plans/" + id + "/options/" + option(seen, 2), member));
        ok(delete("/v1/plans/" + id + "/options/" + option(seen, 2), host));
    }

    // ------------------------------------------------------------------ voting

    @Test
    void approvalVotingCountsEveryApprovalAndReplacesTheCallersVotes() throws Exception {
        var host = newUser("host");
        var ana = newUser("ana");
        var ben = newUser("ben");
        JsonNode plan = createPlan(host, "Where to eat", "Pizza", "Sushi", "Tacos");
        UUID id = id(plan);
        join(id, ana);
        join(id, ben);
        String pizza = option(plan, 0);
        String sushi = option(plan, 1);
        String tacos = option(plan, 2);
        String path = "/v1/plans/" + id + "/votes";

        ok(put(path, host, m("optionIds", List.of(pizza, sushi))));
        ok(put(path, ana, m("optionIds", List.of(sushi, tacos))));
        JsonNode tally = ok(put(path, ben, m("optionIds", List.of(sushi))));
        assertEquals(1, tally.at("/options/0/votes").asInt());
        assertEquals(3, tally.at("/options/1/votes").asInt());
        assertEquals(1, tally.at("/options/2/votes").asInt());
        assertTrue(tally.at("/options/1/votedByMe").asBoolean());
        assertFalse(tally.at("/options/0/votedByMe").asBoolean());
        assertEquals(3, tally.at("/options/1/voters").size());

        JsonNode replaced = ok(put(path, ana, m("optionIds", List.of(tacos))));
        assertEquals(2, replaced.at("/options/1/votes").asInt());
        assertEquals(1, replaced.at("/options/2/votes").asInt());
        assertEquals(1, ok(put(path, ana, m("optionIds", List.of(tacos, tacos, tacos)))).at("/options/2/votes").asInt(), "duplicates count once");
        JsonNode cleared = ok(put(path, ana, m("optionIds", List.of())));
        assertEquals(0, cleared.at("/options/2/votes").asInt());
        assertFalse(cleared.at("/options/2/votedByMe").asBoolean());

        // a tie: Pizza 1 + Tacos 1 after ben also approves Tacos and host leaves Sushi
        ok(put(path, host, m("optionIds", List.of(pizza))));
        ok(put(path, ben, m("optionIds", List.of(tacos))));
        JsonNode tie = ok(get("/v1/plans/" + id, host));
        assertEquals(1, tie.at("/options/0/votes").asInt());
        assertEquals(0, tie.at("/options/1/votes").asInt());
        assertEquals(1, tie.at("/options/2/votes").asInt());
        assertEquals("voting", tie.get("status").asText(), "ties are for the host to resolve");
    }

    @Test
    void votingValidationAndAuthorisation() throws Exception {
        var host = newUser("host");
        var invitee = newUser("invitee");
        JsonNode plan = createPlan(host, "Votes only from members", "A", "B");
        JsonNode other = createPlan(newUser("elsewhere"), "Different plan", "Z");
        UUID id = id(plan);
        followDirect(invitee, host);
        ok(post("/v1/plans/" + id + "/invitations", host, m("userIds", List.of(invitee.id()))));
        String path = "/v1/plans/" + id + "/votes";
        expectError(403, "forbidden", put(path, invitee, m("optionIds", List.of(option(plan, 0)))));
        expectError(404, "not_found", put(path, newUser("stranger"), m("optionIds", List.of(option(plan, 0)))));
        expectError(401, "unauthorized", put(path, null, m("optionIds", List.of(option(plan, 0)))));
        expectError(400, "validation_failed", put(path, host, m("optionIds", List.of(UUID.randomUUID()))));
        expectError(400, "validation_failed", put(path, host, m("optionIds", List.of(option(other, 0)))));
        expectError(400, "validation_failed", put(path, host, m("optionIds", null)));
        expectError(400, "validation_failed", put(path, host, m()));
        assertEquals(0, db.count("SELECT count(*) FROM irl.squad_plan_votes WHERE plan_id = :p", Db.p("p", id)));

        db.update("UPDATE irl.squad_plans SET voting_closes_at = now() - interval '1 minute' WHERE id = :id", Db.p("id", id));
        expectError(409, "conflict", put(path, host, m("optionIds", List.of(option(plan, 0)))));
        db.update("UPDATE irl.squad_plans SET voting_closes_at = NULL, status = 'finalized' WHERE id = :id", Db.p("id", id));
        expectError(409, "conflict", put(path, host, m("optionIds", List.of(option(plan, 0)))));
    }

    @Test
    void theHostHearsAboutVotesOncePerVoterPerDay() throws Exception {
        var host = newUser("host");
        var ana = newUser("ana");
        var ben = newUser("ben");
        JsonNode plan = createPlan(host, "Vote alerts", "A", "B");
        UUID id = id(plan);
        join(id, ana);
        join(id, ben);
        String path = "/v1/plans/" + id + "/votes";
        db.update("DELETE FROM irl.notifications WHERE user_id = :u", Db.p("u", host.id()));
        ok(put(path, ana, m("optionIds", List.of(option(plan, 0)))));
        ok(put(path, ana, m("optionIds", List.of(option(plan, 1)))));
        ok(put(path, ana, m("optionIds", List.of())));
        assertEquals(1, notificationCount(host, "plan_vote"));
        ok(put(path, ben, m("optionIds", List.of(option(plan, 0)))));
        assertEquals(2, notificationCount(host, "plan_vote"));
        ok(put(path, host, m("optionIds", List.of(option(plan, 0)))));
        assertEquals(2, notificationCount(host, "plan_vote"), "the host's own vote never notifies");
        assertEquals(0, notificationCount(ana, "plan_vote"));
    }

    @Test
    void concurrentVotesAndVoteChangesStayConsistent() throws Exception {
        var host = newUser("host");
        JsonNode plan = createPlan(host, "Busy voting", "A", "B", "C");
        UUID id = id(plan);
        List<TestUser> voters = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            var voter = newUser("v" + i);
            join(id, voter);
            voters.add(voter);
        }
        ExecutorService pool = Executors.newFixedThreadPool(8);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (var voter : voters) {
                for (int round = 0; round < 3; round++) {
                    int pick = round;
                    results.add(pool.submit(() -> put("/v1/plans/" + id + "/votes", voter, m("optionIds", List.of(option(plan, pick), option(plan, (pick + 1) % 3)))).status()));
                }
            }
            for (var result : results) assertEquals(200, result.get());
        } finally {
            pool.shutdown();
        }
        assertEquals(16, db.count("SELECT count(*) FROM irl.squad_plan_votes WHERE plan_id = :p", Db.p("p", id)), "each voter ends with exactly two approvals");
        for (var voter : voters) {
            assertEquals(2, db.count("SELECT count(*) FROM irl.squad_plan_votes WHERE plan_id = :p AND user_id = :u", Db.p("p", id, "u", voter.id())));
        }
    }

    // ------------------------------------------------------------------ finalize, cancel, complete

    @Test
    void finalizingFollowsTheHostsChoiceAndCopiesTheEventTime() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        Instant start = Instant.now().plus(Duration.ofDays(4)).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
        UUID event = insertEvent("Indie night", start);
        JsonNode plan = ok(post("/v1/plans", host, m("title", "Pick one", "options", List.of(m("title", "Quiet dinner"), m("eventId", event)))));
        UUID id = id(plan);
        join(id, member);
        String quiet = option(plan, 0);
        String gig = option(plan, 1);
        ok(put("/v1/plans/" + id + "/votes", member, m("optionIds", List.of(quiet))));
        db.update("DELETE FROM irl.notifications WHERE user_id IN (:a, :b)", Db.p("a", host.id(), "b", member.id()));

        expectError(403, "forbidden", post("/v1/plans/" + id + "/finalize", member, m("optionId", gig)));
        expectError(404, "not_found", post("/v1/plans/" + id + "/finalize", newUser("stranger"), m("optionId", gig)));
        expectError(401, "unauthorized", post("/v1/plans/" + id + "/finalize", null, m("optionId", gig)));
        expectError(400, "validation_failed", post("/v1/plans/" + id + "/finalize", host, m("optionId", UUID.randomUUID())));
        expectError(400, "validation_failed", post("/v1/plans/" + id + "/finalize", host, m()));

        JsonNode done = ok(post("/v1/plans/" + id + "/finalize", host, m("optionId", gig)));
        assertEquals("finalized", done.get("status").asText());
        assertEquals(gig, done.get("chosenOptionId").asText(), "the host may overrule the vote");
        assertEquals(start.toString(), done.get("startsAt").asText());
        assertEquals(1, notificationCount(member, "plan_finalized"));
        assertEquals(0, notificationCount(host, "plan_finalized"));
        assertEquals(1, db.count("SELECT count(*) FROM irl.messages m JOIN irl.conversations c ON c.id = m.conversation_id WHERE c.plan_id = :p AND m.kind = 'system'", Db.p("p", id)));
        expectError(409, "conflict", post("/v1/plans/" + id + "/finalize", host, m("optionId", quiet)));
    }

    @Test
    void cancellingNotifiesRevokesInvitationsAndClosesTheChat() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        var invitee = newUser("invitee");
        JsonNode plan = createPlan(host, "Doomed plan", "A");
        UUID id = id(plan);
        join(id, member);
        followDirect(invitee, host);
        ok(post("/v1/plans/" + id + "/invitations", host, m("userIds", List.of(invitee.id()))));
        expectError(403, "forbidden", post("/v1/plans/" + id + "/cancel", member, null));
        expectError(404, "not_found", post("/v1/plans/" + id + "/cancel", newUser("stranger"), null));
        JsonNode cancelled = ok(post("/v1/plans/" + id + "/cancel", host, null));
        assertEquals("cancelled", cancelled.get("status").asText());
        assertEquals(1, notificationCount(member, "plan_cancelled"));
        assertEquals(0, db.count("SELECT count(*) FROM irl.invitations WHERE plan_id = :p AND status = 'pending'", Db.p("p", id)));
        assertEquals("revoked", db.value("SELECT status FROM irl.invitations WHERE plan_id = :p", Db.p("p", id), String.class));
        expectError(404, "not_found", get("/v1/plans/" + id, invitee));
        expectError(409, "conflict", post("/v1/plans/" + id + "/cancel", host, null));
        expectError(409, "conflict", put("/v1/plans/" + id + "/votes", member, m("optionIds", List.of(option(plan, 0)))));
        expectError(409, "conflict", post("/v1/plans/" + id + "/finalize", host, m("optionId", option(plan, 0))));
        expectError(409, "conflict", post("/v1/plans/" + id + "/complete", host, null));
    }

    @Test
    void completingNeedsAFinalisedPlanThatHasStarted() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        UUID event = insertEvent("Future gig", Instant.now().plus(Duration.ofDays(2)));
        JsonNode plan = ok(post("/v1/plans", host, m("title", "Gig plan", "options", List.of(m("eventId", event)))));
        UUID id = id(plan);
        join(id, member);
        expectError(409, "conflict", post("/v1/plans/" + id + "/complete", host, null));
        ok(post("/v1/plans/" + id + "/finalize", host, m("optionId", option(plan, 0))));
        expectError(409, "conflict", post("/v1/plans/" + id + "/complete", host, null));
        expectError(403, "forbidden", post("/v1/plans/" + id + "/complete", member, null));
        db.update("UPDATE irl.squad_plans SET starts_at = now() - interval '2 hours' WHERE id = :id", Db.p("id", id));
        assertEquals("completed", ok(post("/v1/plans/" + id + "/complete", host, null)).get("status").asText());
        assertTrue(db.exists("SELECT 1 FROM irl.squad_plans WHERE id = :id AND closed_at IS NOT NULL", Db.p("id", id)));
        expectError(409, "conflict", post("/v1/plans/" + id + "/complete", host, null));
    }

    // ------------------------------------------------------------------ membership and capacity

    @Test
    void leavingRulesForHostsAndMembers() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        JsonNode plan = createPlan(host, "Leave me", "A", "B");
        UUID id = id(plan);
        join(id, member);
        ok(put("/v1/plans/" + id + "/votes", member, m("optionIds", List.of(option(plan, 0)))));
        expectError(409, "conflict", delete("/v1/plans/" + id + "/membership", host));
        expect(204, delete("/v1/plans/" + id + "/membership", member));
        assertEquals(0, db.count("SELECT count(*) FROM irl.squad_plan_votes WHERE plan_id = :p AND user_id = :u", Db.p("p", id, "u", member.id())));
        assertEquals("left", db.value("SELECT status FROM irl.squad_plan_members WHERE plan_id = :p AND user_id = :u", Db.p("p", id, "u", member.id()), String.class));
        expectError(404, "not_found", get("/v1/plans/" + id, member));
        expectError(404, "not_found", delete("/v1/plans/" + id + "/membership", member));
        assertEquals(1, ok(get("/v1/plans/" + id, host)).get("memberCount").asInt());
        join(id, member);
        assertEquals(2, ok(get("/v1/plans/" + id, host)).get("memberCount").asInt(), "a person who left can rejoin");
        expect(204, delete("/v1/plans/" + id + "/membership", member));
        expect(204, delete("/v1/plans/" + id + "/membership", host));
        assertEquals("cancelled", planStatus(id), "a host who is alone cancels the plan by leaving");
    }

    @Test
    void capacityIsNeverExceededUnderConcurrentJoins() throws Exception {
        var host = newUser("host");
        JsonNode plan = ok(post("/v1/plans", host, m("title", "Small table", "maxMembers", 4)));
        UUID id = id(plan);
        String token = db.value("SELECT share_token FROM irl.squad_plans WHERE id = :id", Db.p("id", id), String.class);
        List<TestUser> crowd = new ArrayList<>();
        for (int i = 0; i < 12; i++) crowd.add(newUser("guest" + i));
        ExecutorService pool = Executors.newFixedThreadPool(8);
        int ok = 0;
        int full = 0;
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (var guest : crowd) results.add(pool.submit(() -> post("/v1/plans/shared/" + token + "/join", guest, null).status()));
            for (var result : results) {
                int status = result.get();
                if (status == 200) ok++;
                else if (status == 409) full++;
                else throw new AssertionError("unexpected status " + status);
            }
        } finally {
            pool.shutdown();
        }
        assertEquals(3, ok, "host plus three guests fill four places");
        assertEquals(9, full);
        assertEquals(4, joined(id));
    }

    // ------------------------------------------------------------------ invitations

    @Test
    void invitingCreatesInvitationsAndNotificationsAndSkipsWhoCannotBeInvited() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        var ana = newUser("ana");
        var blocked = newUser("blocked");
        var blockedMe = newUser("blockedme");
        var already = newUser("already");
        var ghost = newUser("ghost");
        JsonNode plan = createPlan(host, "Invite flow", "A");
        UUID id = id(plan);
        join(id, member);
        join(id, already);
        blockDirect(host, blocked);
        blockDirect(blockedMe, host);
        db.update("UPDATE irl.users SET status = 'deleted' WHERE id = :id", Db.p("id", ghost.id()));
        String path = "/v1/plans/" + id + "/invitations";
        followDirect(ana, host);
        var stranger = newUser("notfollowing");

        JsonNode result = ok(post(path, host, m("userIds", List.of(ana.id(), ana.id(), host.id(), blocked.id(), blockedMe.id(), already.id(), ghost.id(), stranger.id(), UUID.randomUUID()), "message", "Join us!")));
        assertEquals(1, result.get("invited").asInt());
        assertEquals(7, result.get("skipped").asInt());
        assertEquals(1, notificationCount(ana, "invitation"));
        assertEquals(0, notificationCount(blocked, "invitation"));
        assertEquals(0, notificationCount(stranger, "invitation"), "only people who follow the inviter can be invited");
        assertEquals("invited", db.value("SELECT status FROM irl.squad_plan_members WHERE plan_id = :p AND user_id = :u", Db.p("p", id, "u", ana.id()), String.class));
        assertEquals(0, ok(post(path, member, m("userIds", List.of(ana.id())))).get("invited").asInt(), "a pending invitation is not repeated");

        JsonNode mine = ok(get("/v1/me/invitations", ana));
        assertEquals(1, mine.get("items").size());
        assertEquals("plan", mine.at("/items/0/kind").asText());
        assertEquals("pending", mine.at("/items/0/status").asText());
        assertEquals("Join us!", mine.at("/items/0/message").asText());
        assertEquals(host.id().toString(), mine.at("/items/0/inviter/id").asText());
        assertEquals("Invite flow", mine.at("/items/0/plan/title").asText());

        expectError(400, "validation_failed", post(path, host, m("userIds", List.of())));
        List<UUID> many = new ArrayList<>();
        for (int i = 0; i < 21; i++) many.add(UUID.randomUUID());
        expectError(400, "validation_failed", post(path, host, m("userIds", many)));
        expectError(400, "validation_failed", post(path, host, m("userIds", List.of(ana.id()), "message", "x".repeat(201))));
        expectError(404, "not_found", post(path, newUser("stranger"), m("userIds", List.of(ana.id()))));
        expectError(401, "unauthorized", post(path, null, m("userIds", List.of(ana.id()))));
        expectError(403, "forbidden", post(path, ana, m("userIds", List.of(blocked.id()))));
    }

    @Test
    void blockingTakesTheOtherOutOfPlansYouHostAndNobodyCanBringThemBack() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        var ana = newUser("ana");
        JsonNode plan = createPlan(host, "Block flow", "A");
        UUID id = id(plan);
        join(id, member);
        join(id, ana);

        expect(204, put("/v1/users/" + ana.id() + "/block", host, null));
        assertEquals("left", db.value("SELECT status FROM irl.squad_plan_members WHERE plan_id = :p AND user_id = :u", Db.p("p", id, "u", ana.id()), String.class));
        expectError(404, "not_found", get("/v1/plans/" + id, ana));
        followDirect(ana, member);
        assertEquals(0, ok(post("/v1/plans/" + id + "/invitations", member, m("userIds", List.of(ana.id())))).get("invited").asInt());
        assertEquals(2, joined(id));
    }

    @Test
    void invitedOnlyPlansAreInvitedByTheHostAndJoinedByInvitationOnly() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        var ana = newUser("ana");
        JsonNode plan = ok(post("/v1/plans", host, m("title", "Closed circle", "joinPolicy", "invited_only")));
        UUID id = id(plan);
        db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id) VALUES (:p, :u)", Db.p("p", id, "u", member.id()));
        String path = "/v1/plans/" + id + "/invitations";
        expectError(403, "forbidden", post(path, member, m("userIds", List.of(ana.id()))));
        followDirect(ana, host);
        assertEquals(1, ok(post(path, host, m("userIds", List.of(ana.id())))).get("invited").asInt());
        String token = db.value("SELECT share_token FROM irl.squad_plans WHERE id = :id", Db.p("id", id), String.class);
        expectError(403, "forbidden", post("/v1/plans/shared/" + token + "/join", newUser("walkin"), null));
        assertFalse(ok(get("/v1/plans/shared/" + token, null)).get("joinable").asBoolean());
        UUID invitation = UUID.fromString(ok(get("/v1/me/invitations", ana)).at("/items/0/id").asText());
        expect(204, post("/v1/invitations/" + invitation + "/accept", ana, null));
        assertEquals("joined", ok(get("/v1/plans/" + id, ana)).at("/me/status").asText());
    }

    @Test
    void acceptingAndDecliningInvitations() throws Exception {
        var host = newUser("host");
        var ana = newUser("ana");
        var ben = newUser("ben");
        JsonNode plan = createPlan(host, "Answer me", "A");
        UUID id = id(plan);
        followDirect(ana, host);
        followDirect(ben, host);
        ok(post("/v1/plans/" + id + "/invitations", host, m("userIds", List.of(ana.id(), ben.id()))));
        JsonNode list = ok(get("/v1/me/invitations", ana));
        UUID anaInvite = UUID.fromString(list.at("/items/0/id").asText());
        UUID benInvite = UUID.fromString(ok(get("/v1/me/invitations", ben)).at("/items/0/id").asText());

        expectError(404, "not_found", post("/v1/invitations/" + anaInvite + "/accept", ben, null));
        expectError(404, "not_found", post("/v1/invitations/" + UUID.randomUUID() + "/accept", ana, null));
        expectError(401, "unauthorized", post("/v1/invitations/" + anaInvite + "/accept", null, null));
        expect(204, post("/v1/invitations/" + anaInvite + "/accept", ana, null));
        expect(204, post("/v1/invitations/" + anaInvite + "/accept", ana, null));
        expectError(409, "conflict", post("/v1/invitations/" + anaInvite + "/decline", ana, null));
        assertEquals(2, ok(get("/v1/plans/" + id, host)).get("memberCount").asInt());
        assertEquals("accepted", ok(get("/v1/me/invitations", ana)).at("/items/0/status").asText());
        assertEquals(1, notificationCount(host, "plan_update"), "the host hears that someone joined");

        expect(204, post("/v1/invitations/" + benInvite + "/decline", ben, null));
        expect(204, post("/v1/invitations/" + benInvite + "/decline", ben, null));
        assertEquals("declined", db.value("SELECT status FROM irl.squad_plan_members WHERE plan_id = :p AND user_id = :u", Db.p("p", id, "u", ben.id()), String.class));
        expectError(404, "not_found", get("/v1/plans/" + id, ben));
        assertEquals(2, ok(get("/v1/plans/" + id, host)).get("memberCount").asInt());
        expectError(409, "conflict", post("/v1/invitations/" + benInvite + "/accept", ben, null));
    }

    @Test
    void invitationsForClosedOrFullPlansExpireOrFail() throws Exception {
        var host = newUser("host");
        var ana = newUser("ana");
        var ben = newUser("ben");
        JsonNode plan = ok(post("/v1/plans", host, m("title", "Tiny plan", "maxMembers", 2, "options", List.of(m("title", "Option A")))));
        UUID id = id(plan);
        followDirect(ana, host);
        followDirect(ben, host);
        ok(post("/v1/plans/" + id + "/invitations", host, m("userIds", List.of(ana.id(), ben.id()))));
        UUID anaInvite = UUID.fromString(ok(get("/v1/me/invitations", ana)).at("/items/0/id").asText());
        UUID benInvite = UUID.fromString(ok(get("/v1/me/invitations", ben)).at("/items/0/id").asText());
        expect(204, post("/v1/invitations/" + anaInvite + "/accept", ana, null));
        expectError(409, "conflict", post("/v1/invitations/" + benInvite + "/accept", ben, null));
        assertEquals("pending", db.value("SELECT status FROM irl.invitations WHERE id = :id", Db.p("id", benInvite), String.class), "full plans keep the invitation pending");
        db.update("UPDATE irl.squad_plans SET status = 'cancelled' WHERE id = :id", Db.p("id", id));
        expectError(409, "conflict", post("/v1/invitations/" + benInvite + "/accept", ben, null));
        assertEquals("expired", db.value("SELECT status FROM irl.invitations WHERE id = :id", Db.p("id", benInvite), String.class));
    }

    @Test
    void invitationsListPendingFirstAndPaginate() throws Exception {
        var ana = newUser("ana");
        var host = newUser("host");
        List<UUID> pending = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            UUID plan = id(createPlan(host, "Invite " + i, "A"));
            db.update("INSERT INTO irl.invitations (kind, inviter_id, invitee_id, plan_id) VALUES ('plan', :h, :a, :p)", Db.p("h", host.id(), "a", ana.id(), "p", plan));
            Thread.sleep(5);
        }
        UUID answered = id(createPlan(host, "Answered", "A"));
        db.update("INSERT INTO irl.invitations (kind, inviter_id, invitee_id, plan_id, status, created_at) VALUES ('plan', :h, :a, :p, 'declined', now() + interval '1 hour')",
                Db.p("h", host.id(), "a", ana.id(), "p", answered));
        db.update("INSERT INTO irl.invitations (kind, inviter_id, invitee_id, plan_id, status, created_at) VALUES ('plan', :h, :a, :p, 'declined', now() - interval '60 days')",
                Db.p("h", host.id(), "a", ana.id(), "p", answered));

        Set<String> seen = new HashSet<>();
        List<String> order = new ArrayList<>();
        String cursor = null;
        int pages = 0;
        do {
            JsonNode page = ok(get("/v1/me/invitations?limit=2" + (cursor == null ? "" : "&cursor=" + cursor), ana));
            for (JsonNode item : page.get("items")) {
                assertTrue(seen.add(item.get("id").asText()));
                order.add(item.get("status").asText());
            }
            cursor = page.get("nextCursor").isNull() ? null : page.get("nextCursor").asText();
            pages++;
        } while (cursor != null && pages < 10);
        assertEquals(List.of("pending", "pending", "pending", "declined"), order, "pending first; old answered ones are not listed");
        assertEquals(2, pages);
        expectError(400, "validation_failed", get("/v1/me/invitations?cursor=bad", ana));
        expectError(401, "unauthorized", get("/v1/me/invitations", null));
        blockDirect(ana, host);
        assertEquals(0, ok(get("/v1/me/invitations", ana)).get("items").size(), "invitations from blocked people are hidden");
    }

    @Test
    void eventAndCommunityInvitationsCanBeAccepted() throws Exception {
        var inviter = newUser("inviter");
        var ana = newUser("ana");
        UUID event = insertEvent("Rooftop party", Instant.now().plus(Duration.ofDays(3)));
        UUID invitation = db.value("INSERT INTO irl.invitations (kind, inviter_id, invitee_id, event_id, message) VALUES ('event', :i, :a, :e, 'Come!') RETURNING id",
                Db.p("i", inviter.id(), "a", ana.id(), "e", event), UUID.class);
        JsonNode listed = ok(get("/v1/me/invitations", ana));
        assertEquals("event", listed.at("/items/0/kind").asText());
        assertEquals("Rooftop party", listed.at("/items/0/event/title").asText());
        expect(204, post("/v1/invitations/" + invitation + "/accept", ana, null));
        expect(204, post("/v1/invitations/" + invitation + "/accept", ana, null));
        assertEquals("interested", db.value("SELECT status FROM irl.event_attendees WHERE event_id = :e AND user_id = :u", Db.p("e", event, "u", ana.id()), String.class));
        assertEquals(1, db.value("SELECT interested_count FROM irl.events WHERE id = :e", Db.p("e", event), Integer.class));

        attend(inviter, event, "going");
        UUID second = db.value("INSERT INTO irl.invitations (kind, inviter_id, invitee_id, event_id) VALUES ('event', :i, :a, :e) RETURNING id",
                Db.p("i", ana.id(), "a", inviter.id(), "e", event), UUID.class);
        expect(204, post("/v1/invitations/" + second + "/accept", inviter, null));
        assertEquals("going", db.value("SELECT status FROM irl.event_attendees WHERE event_id = :e AND user_id = :u", Db.p("e", event, "u", inviter.id()), String.class), "never downgrades going");
        assertEquals(1, db.value("SELECT interested_count FROM irl.events WHERE id = :e", Db.p("e", event), Integer.class));

        var owner = newUser("owner");
        var invited = newUser("invited");
        var banned = newUser("banned");
        JsonNode created = ok(post("/v1/communities", owner, m("name", "Gated Club", "cityId", cityId("blr"), "visibility", "private", "joinPolicy", "approval")));
        UUID community = id(created);
        db.update("UPDATE irl.communities SET status = 'active' WHERE id = :id", Db.p("id", community));
        followDirect(invited, owner);
        assertEquals(1, ok(post("/v1/communities/" + community + "/invitations", owner, m("userIds", List.of(invited.id()), "message", "Welcome"))).get("invited").asInt());
        JsonNode seen = ok(get("/v1/me/invitations", invited));
        assertEquals("community", seen.at("/items/0/kind").asText());
        assertEquals("Gated Club", seen.at("/items/0/community/name").asText(), "invitees can see a private community card");
        UUID inv = UUID.fromString(seen.at("/items/0/id").asText());
        expectError(403, "forbidden", post("/v1/communities/" + community + "/invitations", invited, m("userIds", List.of(banned.id()))));
        expect(204, post("/v1/invitations/" + inv + "/accept", invited, null));
        assertEquals("active", ok(get("/v1/communities/" + community, invited)).at("/me/status").asText());
        assertEquals(2, db.value("SELECT member_count FROM irl.communities WHERE id = :id", Db.p("id", community), Integer.class));
        expectError(403, "forbidden", post("/v1/communities/" + community + "/invitations", invited, m("userIds", List.of(banned.id()))));
        expectError(404, "not_found", post("/v1/communities/" + community + "/invitations", newUser("stranger"), m("userIds", List.of(banned.id()))));
        expectError(401, "unauthorized", post("/v1/communities/" + community + "/invitations", null, m("userIds", List.of(banned.id()))));
    }

    // ------------------------------------------------------------------ share links

    @Test
    void publicPreviewRevealsNoMembersAndJoinIsRuleBased() throws Exception {
        var host = newUser("host");
        var guest = newUser("guest");
        JsonNode plan = createPlan(host, "Open house", "Rooftop", "Beach");
        UUID id = id(plan);
        String token = db.value("SELECT share_token FROM irl.squad_plans WHERE id = :id", Db.p("id", id), String.class);

        JsonNode preview = ok(get("/v1/plans/shared/" + token, null));
        assertEquals("Open house", preview.get("title").asText());
        assertEquals(host.id().toString(), preview.at("/host/id").asText());
        assertEquals(1, preview.get("memberCount").asInt());
        assertEquals(20, preview.get("maxMembers").asInt());
        assertEquals(2, preview.get("options").size());
        assertEquals("Option Rooftop", preview.at("/options/0/title").asText());
        assertTrue(preview.get("joinable").asBoolean());
        assertFalse(preview.has("members"), "no member list in the preview");
        assertFalse(preview.has("id"));
        assertFalse(preview.has("shareUrl"));
        assertTrue(ok(get("/v1/plans/shared/" + token, guest)).get("joinable").asBoolean());
        expectError(404, "not_found", get("/v1/plans/shared/" + token + "x", null));
        expectError(404, "not_found", get("/v1/plans/shared/short", null));
        expectError(404, "not_found", get("/v1/plans/shared/" + "A".repeat(32), null));

        expectError(401, "unauthorized", post("/v1/plans/shared/" + token + "/join", null, null));
        JsonNode joinedPlan = ok(post("/v1/plans/shared/" + token + "/join", guest, null));
        assertEquals(id.toString(), joinedPlan.get("id").asText());
        assertEquals("member", joinedPlan.at("/me/role").asText());
        assertEquals(2, joinedPlan.get("memberCount").asInt());
        assertEquals(2, ok(post("/v1/plans/shared/" + token + "/join", guest, null)).get("memberCount").asInt(), "joining twice changes nothing");

        var pest = newUser("pest");
        blockDirect(host, pest);
        expectError(404, "not_found", post("/v1/plans/shared/" + token + "/join", pest, null));
        expectError(404, "not_found", get("/v1/plans/shared/" + token, pest));

        ok(post("/v1/plans/" + id + "/cancel", host, null));
        assertFalse(ok(get("/v1/plans/shared/" + token, null)).get("joinable").asBoolean());
        expectError(409, "conflict", post("/v1/plans/shared/" + token + "/join", newUser("late"), null));
    }

    @Test
    void hostsRotateTheLinkAndTheOldOneStopsWorking() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        JsonNode plan = createPlan(host, "Rotate me", "A");
        UUID id = id(plan);
        join(id, member);
        String oldToken = db.value("SELECT share_token FROM irl.squad_plans WHERE id = :id", Db.p("id", id), String.class);
        expectError(403, "forbidden", post("/v1/plans/" + id + "/share-token/rotate", member, null));
        expectError(404, "not_found", post("/v1/plans/" + id + "/share-token/rotate", newUser("stranger"), null));
        expectError(401, "unauthorized", post("/v1/plans/" + id + "/share-token/rotate", null, null));
        JsonNode rotated = ok(post("/v1/plans/" + id + "/share-token/rotate", host, null));
        String newToken = db.value("SELECT share_token FROM irl.squad_plans WHERE id = :id", Db.p("id", id), String.class);
        assertNotEquals(oldToken, newToken);
        assertTrue(rotated.get("shareUrl").asText().endsWith("/p/" + newToken));
        expectError(404, "not_found", get("/v1/plans/shared/" + oldToken, null));
        expectError(404, "not_found", post("/v1/plans/shared/" + oldToken + "/join", newUser("late"), null));
        assertEquals("Rotate me", ok(get("/v1/plans/shared/" + newToken, null)).get("title").asText());
        Set<String> tokens = new HashSet<>();
        for (int i = 0; i < 20; i++) tokens.add(ok(post("/v1/plans/" + id + "/share-token/rotate", host, null)).get("shareUrl").asText());
        assertEquals(20, tokens.size());
    }

    // ------------------------------------------------------------------ lists and cards

    @Test
    void myPlansListsJoinedAndInvitedPlansNewestFirst() throws Exception {
        var ana = newUser("ana");
        var host = newUser("host");
        List<UUID> made = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            UUID plan = id(createPlan(host, "Plan " + i, "A"));
            made.add(plan);
            if (i < 3) join(plan, ana);
            Thread.sleep(5);
        }
        followDirect(ana, host);
        ok(post("/v1/plans/" + made.get(3) + "/invitations", host, m("userIds", List.of(ana.id()))));
        JsonNode first = ok(get("/v1/me/plans?limit=3", ana));
        assertEquals(3, first.get("items").size());
        assertEquals("Plan 3", first.at("/items/0/title").asText());
        assertEquals("invited", first.at("/items/0/me/status").asText());
        JsonNode second = ok(get("/v1/me/plans?limit=3&cursor=" + first.get("nextCursor").asText(), ana));
        assertEquals(1, second.get("items").size());
        assertEquals("Plan 0", second.at("/items/0/title").asText());
        assertTrue(second.get("nextCursor").isNull());
        expect(204, delete("/v1/plans/" + made.get(0) + "/membership", ana));
        assertEquals(3, ok(get("/v1/me/plans", ana)).get("items").size());
        assertEquals(0, ok(get("/v1/me/plans", newUser("none"))).get("items").size());
        expectError(401, "unauthorized", get("/v1/me/plans", null));
    }

    @Test
    void planCardsShowMembersAndPlansOfFriends() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        var fan = newUser("fan");
        var stranger = newUser("stranger");
        UUID plan = id(createPlan(host, "Cards plan", "A"));
        join(plan, member);
        followDirect(fan, host);
        assertTrue(planCards.load(List.of(plan), fan.id()).isEmpty(), "following alone does not show someone's plans");
        followDirect(host, fan);
        assertEquals(1, planCards.load(List.of(plan), member.id()).size());
        assertEquals("joined", planCards.load(List.of(plan), member.id()).get(0).me().status());
        assertEquals(1, planCards.load(List.of(plan), fan.id()).size(), "open voting plans of friends may be offered in the feed");
        assertTrue(planCards.load(List.of(plan), fan.id()).get(0).me() == null);
        assertTrue(planCards.load(List.of(plan), stranger.id()).isEmpty());
        assertTrue(planCards.load(List.of(plan), null).isEmpty());
        blockDirect(host, fan);
        assertTrue(planCards.load(List.of(plan), fan.id()).isEmpty());
        db.update("UPDATE irl.squad_plans SET status = 'cancelled' WHERE id = :id", Db.p("id", plan));
        followDirect(stranger, host);
        followDirect(host, stranger);
        assertTrue(planCards.load(List.of(plan), stranger.id()).isEmpty(), "only voting plans are offered to friends");
        assertEquals(1, planCards.load(List.of(plan), member.id()).size());
    }

    // ------------------------------------------------------------------ jobs

    @Test
    void theDeadlineJobFinalisesAUniqueLeaderOtherwiseAsksTheHost() throws Exception {
        var host = newUser("host");
        var ana = newUser("ana");
        var ben = newUser("ben");
        JsonNode winner = createPlan(host, "Clear winner", "A", "B");
        JsonNode tie = createPlan(host, "Dead heat", "A", "B");
        JsonNode silent = createPlan(host, "Nobody votes", "A", "B");
        for (JsonNode plan : List.of(winner, tie, silent)) {
            join(id(plan), ana);
            join(id(plan), ben);
        }
        ok(put("/v1/plans/" + id(winner) + "/votes", ana, m("optionIds", List.of(option(winner, 1)))));
        ok(put("/v1/plans/" + id(winner) + "/votes", ben, m("optionIds", List.of(option(winner, 1), option(winner, 0)))));
        ok(put("/v1/plans/" + id(tie) + "/votes", ana, m("optionIds", List.of(option(tie, 0)))));
        ok(put("/v1/plans/" + id(tie) + "/votes", ben, m("optionIds", List.of(option(tie, 1)))));
        db.update("UPDATE irl.squad_plans SET voting_closes_at = now() - interval '1 minute' WHERE id IN (:a, :b, :c)", Db.p("a", id(winner), "b", id(tie), "c", id(silent)));
        db.update("DELETE FROM irl.notifications WHERE user_id IN (:a, :b, :c)", Db.p("a", host.id(), "b", ana.id(), "c", ben.id()));

        assertTrue(planService.processDeadlines(Instant.now()) >= 3);
        assertEquals("finalized", planStatus(id(winner)));
        assertEquals(option(winner, 1), db.value("SELECT chosen_option_id::text FROM irl.squad_plans WHERE id = :id", Db.p("id", id(winner)), String.class));
        assertEquals("voting", planStatus(id(tie)));
        assertEquals("voting", planStatus(id(silent)));
        assertEquals(1, db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'plan_finalized'", Db.p("u", ana.id())));
        assertEquals(1, db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'plan_finalized'", Db.p("u", host.id())), "with no acting person the host is told too");
        assertEquals(2, db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'plan_update'", Db.p("u", host.id())), "the host is asked to settle the tie and the silent plan");
        assertEquals(1, db.count("SELECT count(*) FROM irl.messages m JOIN irl.conversations c ON c.id = m.conversation_id WHERE c.plan_id = :p AND m.kind = 'system'", Db.p("p", id(winner))));

        planService.processDeadlines(Instant.now());
        assertEquals(2, db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'plan_update'", Db.p("u", host.id())), "a second run does nothing");
        expectError(409, "conflict", put("/v1/plans/" + id(tie) + "/votes", ana, m("optionIds", List.of(option(tie, 1)))));
        ok(post("/v1/plans/" + id(tie) + "/finalize", host, m("optionId", option(tie, 0))));
        assertEquals("finalized", planStatus(id(tie)));
    }

    @Test
    void remindersGoOutOnceAt24HoursAndTwoHours() throws Exception {
        var host = newUser("host");
        var member = newUser("member");
        Instant start = Instant.now().plus(Duration.ofDays(5));
        UUID event = insertEvent("Reminder gig", start);
        JsonNode plan = ok(post("/v1/plans", host, m("title", "Remind us", "options", List.of(m("eventId", event)))));
        UUID id = id(plan);
        join(id, member);
        JsonNode voting = createPlan(host, "Still voting", "A");
        ok(post("/v1/plans/" + id + "/finalize", host, m("optionId", option(plan, 0))));
        db.update("DELETE FROM irl.notifications WHERE user_id IN (:a, :b)", Db.p("a", host.id(), "b", member.id()));
        db.update("UPDATE irl.squad_plans SET status = 'completed' WHERE status = 'finalized' AND id <> :id", Db.p("id", id)); // other tests' plans are not due here

        assertEquals(0, planService.sendReminders(start.minus(Duration.ofDays(2))));
        assertEquals(0, db.count("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'plan_update'", Db.p("u", member.id())));
        assertEquals(1, planService.sendReminders(start.minus(Duration.ofHours(20))));
        assertEquals(2, db.count("SELECT count(*) FROM irl.notifications WHERE type = 'plan_update' AND target ->> 'id' = :p", Db.p("p", id.toString())), "host and member");
        assertEquals(0, planService.sendReminders(start.minus(Duration.ofHours(19))), "the day-before reminder is sent once");
        assertEquals(1, planService.sendReminders(start.minus(Duration.ofMinutes(90))));
        assertEquals(4, db.count("SELECT count(*) FROM irl.notifications WHERE type = 'plan_update' AND target ->> 'id' = :p", Db.p("p", id.toString())));
        assertEquals(0, planService.sendReminders(start.minus(Duration.ofMinutes(60))));
        assertEquals("voting", planStatus(id(voting)));
        assertEquals(0, db.count("SELECT count(*) FROM irl.notifications WHERE type = 'plan_update' AND target ->> 'id' = :p", Db.p("p", id(voting).toString())), "only finalised plans are reminded");
    }

    @Test
    void finishedPlansAreCompletedByTheJob() throws Exception {
        var host = newUser("host");
        JsonNode plan = createPlan(host, "Long ago", "A");
        UUID id = id(plan);
        ok(post("/v1/plans/" + id + "/finalize", host, m("optionId", option(plan, 0))));
        assertEquals(0, planService.completeEnded(Instant.now()));
        db.update("UPDATE irl.squad_plans SET starts_at = now() - interval '9 hours' WHERE id = :id", Db.p("id", id));
        assertEquals(1, planService.completeEnded(Instant.now()));
        assertEquals("completed", planStatus(id));
        assertEquals(0, planService.completeEnded(Instant.now()));
    }
}
