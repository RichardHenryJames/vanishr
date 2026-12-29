package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

class OrganizersApiTest extends DiscoveryTestSupport {
    private Map<String, Object> input(String name) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        m.put("description", "We run sample events.");
        m.put("website", "https://example.com/team");
        m.put("instagramHandle", "@sample_team");
        return m;
    }

    private static String unique(String prefix) {
        return prefix + " " + Text.random("abcdefghjkmnpqrstuvwxyz", 8);
    }

    @Test
    void creatingAnOrganizerMakesTheCreatorTheOwner() throws Exception {
        TestUser ana = newUser("ana");
        City city = newCity("org");
        Map<String, Object> m = input(unique("Lantern Collective"));
        m.put("cityId", city.id());
        var created = post("/v1/organizers", ana, m);
        assertEquals(201, created.status(), created.body());
        JsonNode o = created.json();
        assertTrue(o.get("slug").asText().startsWith("lantern-collective"), o.get("slug").asText());
        assertTrue(o.get("canEdit").asBoolean());
        assertEquals("none", o.get("verificationStatus").asText());
        assertFalse(o.get("verified").asBoolean());
        assertEquals("sample_team", o.get("instagramHandle").asText());
        assertEquals(city.slug(), o.get("city").get("slug").asText());
        assertEquals(1, intOf("SELECT count(*) FROM irl.organizer_members WHERE organizer_id = :o AND user_id = :u AND role = 'owner'", "o", UUID.fromString(o.get("id").asText()), "u", ana.id()));
        assertEquals(List.of(o.get("id").asText()), texts(get("/v1/me/organizers", ana).json(), "id"));
    }

    @Test
    void creationIsValidatedGuardedAndLimited() throws Exception {
        TestUser ana = newUser("ana");
        assertEquals(401, post("/v1/organizers", null, input("Nobody Collective")).status());
        Map<String, Object> bad = input("x");
        bad.put("website", "http://insecure.example.com");
        bad.put("instagramHandle", "no spaces allowed");
        bad.put("cityId", UUID.randomUUID());
        var response = post("/v1/organizers", ana, bad);
        assertEquals(400, response.status());
        for (String f : List.of("name", "website", "instagramHandle", "cityId")) assertTrue(response.json().get("error").get("fields").has(f), f);
        String name = unique("Twice Collective");
        assertEquals(201, post("/v1/organizers", ana, input(name)).status());
        var again = post("/v1/organizers", ana, input(name));
        assertEquals(409, again.status());
        assertEquals("duplicate", again.json().get("error").get("code").asText());
        for (int i = 0; i < 4; i++) assertEquals(201, post("/v1/organizers", ana, input(unique("Many Collective"))).status());
        assertEquals(429, post("/v1/organizers", ana, input(unique("Too Many Collective"))).status());
    }

    @Test
    void slugsStayUniqueForTheSameName() throws Exception {
        TestUser a = newUser("a");
        TestUser b = newUser("b");
        String name = unique("Same Name Crew");
        String s1 = post("/v1/organizers", a, input(name)).json().get("slug").asText();
        String s2 = post("/v1/organizers", b, input(name)).json().get("slug").asText();
        assertFalse(s1.equals(s2));
    }

    @Test
    void publicProfileHidesPendingVerificationAndPrivateFieldsAndListsUpcomingEvents() throws Exception {
        City city = newCity("orgpub");
        TestUser owner = newUser("owner");
        UUID id = organizer(owner, "Public Profile Crew", false);
        db.update("UPDATE irl.organizers SET verification_status = 'pending', description = 'About us' WHERE id = :o", Db.p("o", id));
        UUID upcoming = event(city).organizer(id).at(Instant.now().plus(Duration.ofDays(2))).save();
        event(city).organizer(id).status("pending_review").save();
        event(city).organizer(id).visibility("unlisted").save();
        event(city).organizer(id).status("completed").at(Instant.now().minus(Duration.ofDays(2))).save();
        UUID venue = venue(city, "Crew Hall", city.lat(), city.lng(), "theatre", 0.5);
        db.update("INSERT INTO irl.venue_organizers (venue_id, organizer_id) VALUES (:v, :o)", Db.p("v", venue, "o", id));
        JsonNode anonymous = get("/v1/organizers/" + id, null).json();
        assertEquals("none", anonymous.get("verificationStatus").asText());
        assertFalse(anonymous.get("canEdit").asBoolean());
        assertEquals(List.of(upcoming.toString()), texts(anonymous.get("upcoming"), "id"));
        assertEquals("Crew Hall", anonymous.get("venues").get(0).get("name").asText());
        assertEquals("About us", anonymous.get("description").asText());
        JsonNode member = get("/v1/organizers/" + id, owner).json();
        assertEquals("pending", member.get("verificationStatus").asText());
        assertTrue(member.get("canEdit").asBoolean());
        String slug = anonymous.get("slug").asText();
        assertEquals(id.toString(), get("/v1/organizers/by-slug/" + slug, null).json().get("id").asText());
        assertEquals(404, get("/v1/organizers/by-slug/nope-" + Text.random("abc", 6), null).status());
        assertEquals(404, get("/v1/organizers/" + UUID.randomUUID(), null).status());
    }

    @Test
    void suspendedOrganizersDisappearForThePublic() throws Exception {
        TestUser owner = newUser("owner");
        UUID id = organizer(owner, "Gone Crew", false);
        db.update("UPDATE irl.organizers SET status = 'suspended' WHERE id = :o", Db.p("o", id));
        assertEquals(404, get("/v1/organizers/" + id, null).status());
        assertEquals(200, get("/v1/organizers/" + id, owner).status());
    }

    @Test
    void membersCanEditTheProfileButTheSlugNeverChanges() throws Exception {
        TestUser owner = newUser("owner");
        TestUser mate = newUser("mate");
        TestUser stranger = newUser("stranger");
        UUID id = organizer(owner, "Edit Crew", false);
        addMember(id, mate);
        String slug = get("/v1/organizers/" + id, null).json().get("slug").asText();
        var ok = patch("/v1/organizers/" + id, mate, map("name", "Renamed Crew", "description", "New text", "website", "https://example.com/new"));
        assertEquals(200, ok.status(), ok.body());
        assertEquals("Renamed Crew", ok.json().get("name").asText());
        assertEquals(slug, ok.json().get("slug").asText());
        assertEquals(403, patch("/v1/organizers/" + id, stranger, map("description", "x")).status());
        assertEquals(401, patch("/v1/organizers/" + id, null, map("description", "x")).status());
        assertEquals(400, patch("/v1/organizers/" + id, owner, map("verificationStatus", "verified")).status());
        assertEquals(400, patch("/v1/organizers/" + id, owner, map("website", "http://nope")).status());
        assertEquals(400, patch("/v1/organizers/" + id, owner, map("logoImageId", UUID.randomUUID())).status());
        assertEquals("none", get("/v1/organizers/" + id, owner).json().get("verificationStatus").asText(), "clients cannot verify themselves");
    }

    @Test
    void verificationRequestsAreOnePendingAtATime() throws Exception {
        TestUser owner = newUser("owner");
        TestUser stranger = newUser("stranger");
        UUID id = organizer(owner, "Verify Crew", false);
        assertEquals(400, post("/v1/organizers/" + id + "/verification-request", owner, map("evidence", "short")).status());
        assertEquals(403, post("/v1/organizers/" + id + "/verification-request", stranger, map("evidence", "https://example.com/proof of work")).status());
        assertEquals(204, post("/v1/organizers/" + id + "/verification-request", owner, map("evidence", "Our page https://example.com/team and our permits")).status());
        assertEquals("pending", get("/v1/organizers/" + id, owner).json().get("verificationStatus").asText());
        assertEquals(409, post("/v1/organizers/" + id + "/verification-request", owner, map("evidence", "Sending the same thing twice")).status());
        assertEquals(1, intOf("SELECT count(*) FROM irl.organizer_verification_requests WHERE organizer_id = :o AND status = 'pending'", "o", id));
        UUID done = organizer(owner, "Verified Crew", true);
        assertEquals(409, post("/v1/organizers/" + done + "/verification-request", owner, map("evidence", "Already verified, should not matter")).status());
        UUID retry = organizer(owner, "Rejected Crew", false);
        db.update("UPDATE irl.organizers SET verification_status = 'rejected' WHERE id = :o", Db.p("o", retry));
        assertEquals(204, post("/v1/organizers/" + retry + "/verification-request", owner, map("evidence", "Better evidence this time round")).status());
        assertEquals(401, post("/v1/organizers/" + id + "/verification-request", null, map("evidence", "Not signed in at all")).status());
    }

    @Test
    void announcementsReachAttendeesAndAreLimitedToThreePerEventPerDay() throws Exception {
        City city = newCity("ann");
        TestUser owner = newUser("owner");
        TestUser fan = newUser("fan");
        TestUser maybe = newUser("maybe");
        TestUser stranger = newUser("stranger");
        UUID org = organizer(owner, "Announcing Crew", true);
        UUID mine = event(city).organizer(org).title("Gig Night").save();
        UUID someoneElses = event(city).organizer(organizer(newUser("other"), "Other Crew", true)).save();
        attend(mine, fan, "going");
        attend(mine, maybe, "interested");
        attend(mine, owner, "going");
        assertEquals(403, post("/v1/organizers/" + org + "/announcements", stranger, map("eventId", mine, "message", "Doors at 7")).status());
        assertEquals(400, post("/v1/organizers/" + org + "/announcements", owner, map("eventId", mine, "message", "no")).status());
        assertEquals(400, post("/v1/organizers/" + org + "/announcements", owner, map("eventId", someoneElses, "message", "Not my event")).status());
        assertEquals(400, post("/v1/organizers/" + org + "/announcements", owner, map("message", "No event given")).status());
        var first = post("/v1/organizers/" + org + "/announcements", owner, map("eventId", mine, "message", "Doors open at 7 pm"));
        assertEquals(201, first.status(), first.body());
        assertEquals(2, first.json().get("recipients").asInt(), "the two attendees, never the sender");
        assertEquals("Announcing Crew: Gig Night", db.value("SELECT title FROM irl.notifications WHERE user_id = :u AND type = 'organizer_announcement'", Db.p("u", fan.id()), String.class));
        assertEquals("Doors open at 7 pm", db.value("SELECT body FROM irl.notifications WHERE user_id = :u AND type = 'organizer_announcement'", Db.p("u", maybe.id()), String.class));
        assertEquals(0, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'organizer_announcement'", "u", owner.id()));
        assertEquals(201, post("/v1/organizers/" + org + "/announcements", owner, map("eventId", mine, "message", "Support act announced")).status());
        assertEquals(201, post("/v1/organizers/" + org + "/announcements", owner, map("eventId", mine, "message", "Parking is limited")).status());
        var fourth = post("/v1/organizers/" + org + "/announcements", owner, map("eventId", mine, "message", "Fourth message today"));
        assertEquals(429, fourth.status());
        assertNotNull(fourth.header("Retry-After"));
        assertEquals(3, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'organizer_announcement'", "u", fan.id()));
        UUID second = event(city).organizer(org).save();
        attend(second, fan, "going");
        assertEquals(201, post("/v1/organizers/" + org + "/announcements", owner, map("eventId", second, "message", "A different event is fine")).status(), "the limit is per event");
    }

    @Test
    void theTeamListsItsEventsInEveryStateWithTheRejectionReason() throws Exception {
        City city = newCity("orgev");
        TestUser owner = newUser("owner");
        TestUser mate = newUser("mate");
        TestUser staff = newUser("mod", "moderator");
        UUID id = organizer(owner, unique("Review Crew"), false);
        addMember(id, mate);
        Instant now = Instant.now();
        UUID rejected = event(city).organizer(id).status("rejected").at(now.plus(Duration.ofDays(9))).published(null).save();
        UUID pending = event(city).organizer(id).status("pending_review").at(now.plus(Duration.ofDays(8))).published(null).save();
        UUID live = event(city).organizer(id).at(now.plus(Duration.ofDays(7))).save();
        UUID cancelled = event(city).organizer(id).status("cancelled").at(now.plus(Duration.ofDays(6))).save();
        UUID removed = event(city).organizer(id).status("removed").at(now.plus(Duration.ofDays(5))).save();
        event(city).organizer(organizer(owner, unique("Other Crew"), false)).save();
        db.update("INSERT INTO irl.moderation_actions (moderator_id, action, target_type, target_id, reason) VALUES (:m, 'reject', 'event', :t, 'Add the venue address.')",
                Db.p("m", staff.id(), "t", rejected.toString()));
        String path = "/v1/organizers/" + id + "/events";

        var response = get(path, mate);
        assertEquals(200, response.status(), response.body());
        assertEquals("private, no-store", response.header("Cache-Control"));
        JsonNode items = response.json().get("items");
        assertEquals(List.of(rejected.toString(), pending.toString(), live.toString(), cancelled.toString()), texts(items, "id"));
        assertEquals(List.of("rejected", "pending", "approved", "approved"), texts(items, "reviewStatus"));
        assertEquals("Add the venue address.", items.get(0).get("rejectionReason").asText());
        assertTrue(items.get(1).get("rejectionReason").isNull());

        JsonNode first = get(path + "?limit=3", owner).json();
        JsonNode second = get(path + "?limit=3&cursor=" + first.get("nextCursor").asText(), owner).json();
        assertEquals(List.of(cancelled.toString()), texts(second.get("items"), "id"));
        assertTrue(second.get("nextCursor").isNull());
        assertEquals(List.of(removed.toString()), texts(get(path + "?status=removed", staff).json().get("items"), "id"));
        assertEquals(List.of(pending.toString()), texts(get(path + "?status=pending_review", owner).json().get("items"), "id"));

        assertEquals(400, get(path + "?status=lost", owner).status());
        assertEquals(403, get(path, newUser("stranger")).status());
        assertEquals(401, get(path, null).status());
        assertEquals(404, get("/v1/organizers/" + UUID.randomUUID() + "/events", owner).status());
    }

    @Test
    void myOrganizersListsOnlyTheTeamsIBelongTo() throws Exception {
        TestUser owner = newUser("owner");
        TestUser mate = newUser("mate");
        TestUser loner = newUser("loner");
        UUID a = organizer(owner, "My Crew A", false);
        UUID b = organizer(newUser("other"), "Their Crew", false);
        addMember(b, mate);
        UUID c = organizer(mate, "Mates Crew", true);
        assertEquals(List.of(a.toString()), texts(get("/v1/me/organizers", owner).json(), "id"));
        JsonNode mine = get("/v1/me/organizers", mate).json();
        assertEquals(2, mine.size());
        assertTrue(mine.get(0).get("canEdit").asBoolean());
        assertEquals(0, get("/v1/me/organizers", loner).json().size());
        assertEquals(401, get("/v1/me/organizers", null).status());
        assertNotNull(c);
    }
}
