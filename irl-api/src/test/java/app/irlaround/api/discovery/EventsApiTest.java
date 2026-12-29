package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Text;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class EventsApiTest extends DiscoveryTestSupport {
    private Map<String, Object> body(City city, String title) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", title);
        m.put("description", "A sample description.");
        m.put("categoryId", "music-concerts");
        m.put("cityId", city.id());
        m.put("location", map("lat", city.lat() + 0.01, "lng", city.lng() + 0.01));
        m.put("locationName", "The Test Hall");
        m.put("startsAt", Instant.now().plus(Duration.ofDays(3)));
        m.put("priceMin", 499);
        m.put("priceMax", 1499);
        return m;
    }

    private String title() {
        return "Indie Night " + Text.random("abcdefghjkmnpqrstuvwxyz", 8);
    }

    // ------------------------------------------------------------------ publish rules

    @Test
    void aMemberOfAVerifiedOrganizerPublishesImmediately() throws Exception {
        City city = newCity("pub");
        TestUser owner = newUser("host");
        UUID org = organizer(owner, "Verified Hosts", true);
        Map<String, Object> m = body(city, title());
        m.put("organizerId", org);
        var created = post("/v1/events", owner, m);
        assertEquals(201, created.status(), created.body());
        JsonNode e = created.json();
        assertEquals("published", e.get("status").asText());
        assertEquals("confirmed", e.get("confidence").asText());
        assertTrue(e.get("slug").asText().matches("[a-z0-9-]+-[a-z0-9]{4}"), e.get("slug").asText());
        assertEquals("http://localhost:3000/" + city.slug() + "/events/" + e.get("slug").asText(), e.get("shareUrl").asText());
        assertTrue(e.get("canEdit").asBoolean());
        assertEquals("₹499 – ₹1,499", e.get("price").get("label").asText());
        assertEquals("Music & Concerts", e.get("category").get("name").asText());
        assertEquals(org.toString(), e.get("organizer").get("id").asText());
        assertTrue(e.get("organizer").get("verified").asBoolean());
        assertEquals(0, e.get("goingCount").asInt());
        assertTrue(e.get("distanceKm").isNull());
        // reachable by id and by city and slug, anonymously
        assertEquals(200, get("/v1/events/" + e.get("id").asText(), null).status());
        var bySlug = get("/v1/cities/" + city.slug() + "/events/" + e.get("slug").asText(), null);
        assertEquals(200, bySlug.status());
        assertEquals(e.get("id").asText(), bySlug.json().get("id").asText());
        assertFalse(bySlug.json().get("canEdit").asBoolean());
    }

    @Test
    void anOrdinaryUsersPublicEventWaitsForReviewAndIsHidden() throws Exception {
        City city = newCity("rev");
        TestUser ana = newUser("ana");
        TestUser other = newUser("other");
        TestUser staff = newUser("mod", "moderator");
        var created = post("/v1/events", ana, body(city, title()));
        assertEquals(201, created.status(), created.body());
        String id = created.json().get("id").asText();
        assertEquals("pending_review", created.json().get("status").asText());
        assertEquals(404, get("/v1/events/" + id, null).status());
        assertEquals(404, get("/v1/events/" + id, other).status());
        assertEquals(200, get("/v1/events/" + id, ana).status());
        assertEquals(200, get("/v1/events/" + id, staff).status());
        assertEquals(404, get("/v1/cities/" + city.slug() + "/events/" + created.json().get("slug").asText(), null).status());
        JsonNode list = get("/v1/events?city=" + city.slug(), null).json();
        assertEquals(0, list.get("items").size());
    }

    @Test
    void unlistedEventsPublishAtOnceButStayOutOfListings() throws Exception {
        City city = newCity("unl");
        TestUser ana = newUser("ana");
        Map<String, Object> m = body(city, title());
        m.put("visibility", "unlisted");
        var created = post("/v1/events", ana, m);
        assertEquals(201, created.status(), created.body());
        String id = created.json().get("id").asText();
        assertEquals("published", created.json().get("status").asText());
        assertEquals("unlisted", created.json().get("visibility").asText());
        assertEquals(200, get("/v1/events/" + id, null).status(), "anyone with the link can open it");
        assertEquals(0, get("/v1/events?city=" + city.slug(), null).json().get("items").size());
        assertEquals(0, get("/v1/events/map?city=" + city.slug() + "&bbox=" + (city.lng() - 1) + "," + (city.lat() - 1) + "," + (city.lng() + 1) + "," + (city.lat() + 1), null).json().get("pins").size());
    }

    @Test
    void staffPublishImmediatelyAndMayImportPastEvents() throws Exception {
        City city = newCity("adm");
        TestUser admin = newUser("boss", "admin");
        Map<String, Object> m = body(city, title());
        m.put("startsAt", Instant.now().minus(Duration.ofDays(30)));
        var created = post("/v1/events", admin, m);
        assertEquals(201, created.status(), created.body());
        assertEquals("published", created.json().get("status").asText());
    }

    // ------------------------------------------------------------------ validation

    @Test
    void validationReportsEveryProblemAtOnce() throws Exception {
        City city = newCity("val");
        TestUser ana = newUser("ana");
        Map<String, Object> m = body(city, "ab");
        m.put("categoryId", "no-such-category");
        m.put("startsAt", Instant.now().minus(Duration.ofDays(1)));
        m.put("endsAt", Instant.now().minus(Duration.ofDays(2)));
        m.put("priceMin", 900);
        m.put("priceMax", 100);
        m.put("bookingUrl", "http://insecure.example.com/tickets");
        m.put("extraCategoryIds", List.of("comedy", "nightlife", "workshops", "networking"));
        var response = post("/v1/events", ana, m);
        assertEquals(400, response.status());
        JsonNode fields = response.json().get("error").get("fields");
        for (String field : List.of("title", "categoryId", "startsAt", "endsAt", "priceMax", "bookingUrl", "extraCategoryIds"))
            assertTrue(fields.has(field), "missing field error: " + field + " in " + fields);
        assertEquals("validation_failed", response.json().get("error").get("code").asText());
    }

    @Test
    void locationMustBeGivenAndInsideTheCity() throws Exception {
        City city = newCity("loc");
        TestUser ana = newUser("ana");
        Map<String, Object> far = body(city, title());
        far.put("location", map("lat", 28.6139, "lng", 77.2090));
        assertTrue(post("/v1/events", ana, far).json().get("error").get("fields").has("location"));
        Map<String, Object> none = body(city, title());
        none.remove("location");
        assertTrue(post("/v1/events", ana, none).json().get("error").get("fields").has("location"));
        Map<String, Object> bad = body(city, title());
        bad.put("location", map("lat", 123, "lng", 400));
        assertEquals(400, post("/v1/events", ana, bad).status());
    }

    @Test
    void aFreeEventCannotHaveAPriceAndMustUseHttpsLinks() throws Exception {
        City city = newCity("fre");
        TestUser ana = newUser("ana");
        Map<String, Object> m = body(city, title());
        m.put("isFree", true);
        assertTrue(post("/v1/events", ana, m).json().get("error").get("fields").has("isFree"));
        Map<String, Object> free = body(city, title());
        free.put("isFree", true);
        free.remove("priceMin");
        free.remove("priceMax");
        free.put("bookingUrl", "https://tickets.example.com/x");
        var created = post("/v1/events", ana, free);
        assertEquals(201, created.status(), created.body());
        assertEquals("Free", created.json().get("price").get("label").asText());
        assertTrue(created.json().get("price").get("isFree").asBoolean());
    }

    @Test
    void unknownFieldsAndMalformedJsonAreRejected() throws Exception {
        City city = newCity("unk");
        TestUser ana = newUser("ana");
        Map<String, Object> m = body(city, title());
        m.put("status", "published");
        assertEquals(400, post("/v1/events", ana, m).status());
        assertEquals(400, post("/v1/events", ana, "{not json").status());
        assertEquals(401, post("/v1/events", null, body(city, title())).status());
    }

    @Test
    void plainTextIsStoredAsIs() throws Exception {
        City city = newCity("txt");
        TestUser ana = newUser("ana");
        Map<String, Object> m = body(city, "Fun <b>night</b> " + Text.random("abcdefghjkmnpqrstuvwxyz", 6));
        m.put("description", "<script>alert(1)</script>\u0007bell");
        var created = post("/v1/events", ana, m);
        assertEquals(201, created.status(), created.body());
        assertEquals("<script>alert(1)</script>bell", created.json().get("description").asText());
    }

    // ------------------------------------------------------------------ duplicates, idempotency, limits

    @Test
    void anIdenticalEventInTheSameCityIsADuplicate() throws Exception {
        City city = newCity("dup");
        TestUser ana = newUser("ana");
        TestUser bob = newUser("bob");
        TestUser admin = newUser("boss", "admin");
        Map<String, Object> m = body(city, title());
        assertEquals(201, post("/v1/events", ana, m).status());
        var again = post("/v1/events", bob, m);
        assertEquals(409, again.status());
        assertEquals("duplicate", again.json().get("error").get("code").asText());
        assertEquals(201, post("/v1/events", admin, m).status(), "admins may add it again");
        assertEquals(2, intOf("SELECT count(*) FROM irl.events WHERE city_id = :c", "c", city.id()));
    }

    @Test
    void anIdempotencyKeyReturnsTheFirstResultInsteadOfCreatingTwice() throws Exception {
        City city = newCity("idem");
        TestUser ana = newUser("ana");
        Map<String, Object> m = body(city, title());
        var first = call(MockMvcRequestBuilders.post("/v1/events").header("Idempotency-Key", "key-" + Text.random("abcdef", 12)), ana, m);
        assertEquals(201, first.status(), first.body());
        String key = "key-" + Text.random("abcdef", 12);
        var a = call(MockMvcRequestBuilders.post("/v1/events").header("Idempotency-Key", key), ana, body(city, title()));
        var b = call(MockMvcRequestBuilders.post("/v1/events").header("Idempotency-Key", key), ana, body(city, title()));
        assertEquals(201, a.status(), a.body());
        assertEquals(201, b.status(), b.body());
        assertEquals(a.json().get("id").asText(), b.json().get("id").asText());
        assertEquals(2, intOf("SELECT count(*) FROM irl.events WHERE city_id = :c", "c", city.id()));
        var tooShort = call(MockMvcRequestBuilders.post("/v1/events").header("Idempotency-Key", "short"), ana, body(city, title()));
        assertEquals(400, tooShort.status());
    }

    @Test
    void anIdenticalRetryWithoutAKeyIsRejectedAsDuplicate() throws Exception {
        City city = newCity("retry");
        TestUser ana = newUser("ana");
        Map<String, Object> m = body(city, title());
        assertEquals(201, post("/v1/events", ana, m).status());
        assertEquals(409, post("/v1/events", ana, m).status());
    }

    @Test
    void creationIsRateLimitedPerDay() throws Exception {
        City city = newCity("rate");
        TestUser ana = newUser("ana");
        for (int i = 0; i < 3; i++) {
            Map<String, Object> m = body(city, title());
            m.put("visibility", "unlisted");
            assertEquals(201, post("/v1/events", ana, m).status());
        }
        Map<String, Object> fourth = body(city, title());
        fourth.put("visibility", "unlisted");
        var limited = post("/v1/events", ana, fourth);
        assertEquals(429, limited.status());
        assertNotNull(limited.header("Retry-After"));
        assertEquals("rate_limited", limited.json().get("error").get("code").asText());
        TestUser host = newUser("host");
        UUID org = organizer(host, "Prolific", false);
        for (int i = 0; i < 4; i++) {
            Map<String, Object> m = body(city, title());
            m.put("visibility", "unlisted");
            assertEquals(201, post("/v1/events", host, m).status(), "organizer members may create more");
        }
        assertNotNull(org);
    }

    @Test
    void youCanOnlyPostForAnOrganizerYouBelongTo() throws Exception {
        City city = newCity("own");
        TestUser owner = newUser("owner");
        TestUser stranger = newUser("stranger");
        UUID org = organizer(owner, "Closed Shop", true);
        Map<String, Object> m = body(city, title());
        m.put("organizerId", org);
        var response = post("/v1/events", stranger, m);
        assertEquals(400, response.status());
        assertTrue(response.json().get("error").get("fields").has("organizerId"));
    }

    // ------------------------------------------------------------------ update, cancel, remove

    @Test
    void onlyTheCreatorOrTheTeamCanEditAndHiddenEventsAre404() throws Exception {
        City city = newCity("edit");
        TestUser owner = newUser("owner");
        TestUser teammate = newUser("mate");
        TestUser stranger = newUser("stranger");
        UUID org = organizer(owner, "Team", true);
        addMember(org, teammate);
        Map<String, Object> m = body(city, title());
        m.put("organizerId", org);
        String id = post("/v1/events", owner, m).json().get("id").asText();
        assertEquals(403, patch("/v1/events/" + id, stranger, map("description", "x")).status());
        assertEquals(401, patch("/v1/events/" + id, null, map("description", "x")).status());
        var ok = patch("/v1/events/" + id, teammate, map("description", "Edited by a teammate"));
        assertEquals(200, ok.status(), ok.body());
        assertEquals("Edited by a teammate", ok.json().get("description").asText());
        TestUser ana = newUser("ana");
        String pending = post("/v1/events", ana, body(city, title())).json().get("id").asText();
        assertEquals(404, patch("/v1/events/" + pending, stranger, map("description", "x")).status(), "pending events are invisible to strangers");
    }

    @Test
    void updateValidatesAndRejectsForbiddenFields() throws Exception {
        City city = newCity("upv");
        TestUser ana = newUser("ana");
        Map<String, Object> m = body(city, title());
        m.put("visibility", "unlisted");
        String id = post("/v1/events", ana, m).json().get("id").asText();
        assertEquals(400, patch("/v1/events/" + id, ana, map("status", "published")).status());
        assertEquals(400, patch("/v1/events/" + id, ana, map("cityId", UUID.randomUUID())).status());
        var bad = patch("/v1/events/" + id, ana, map("title", "x", "startsAt", Instant.now().minus(Duration.ofDays(2))));
        assertEquals(400, bad.status());
        assertTrue(bad.json().get("error").get("fields").has("title"));
        assertTrue(bad.json().get("error").get("fields").has("startsAt"));
        assertEquals(400, patch("/v1/events/" + id, ana, "[1]").status());
    }

    @Test
    void changingTimeOrPlaceNotifiesAttendeesOncePerHourAndClearsReminders() throws Exception {
        City city = newCity("chg");
        TestUser host = newUser("host");
        UUID org = organizer(host, "Verified", true);
        TestUser fan = newUser("fan");
        TestUser maybe = newUser("maybe");
        Map<String, Object> m = body(city, title());
        m.put("organizerId", org);
        String id = post("/v1/events", host, m).json().get("id").asText();
        attend(UUID.fromString(id), fan, "going");
        attend(UUID.fromString(id), maybe, "interested");
        db.update("INSERT INTO irl.reminder_log (user_id, event_id, kind) VALUES (:u, :e, 'day_before')", app.irlaround.api.common.Db.p("u", fan.id(), "e", UUID.fromString(id)));
        assertEquals(200, patch("/v1/events/" + id, host, map("description", "Only the text changed")).status());
        assertEquals(0, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'event_changed'", "u", fan.id()));
        assertEquals(1, intOf("SELECT count(*) FROM irl.reminder_log WHERE event_id = :e", "e", UUID.fromString(id)));
        assertEquals(200, patch("/v1/events/" + id, host, map("startsAt", Instant.now().plus(Duration.ofDays(5)))).status());
        assertEquals(1, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'event_changed'", "u", fan.id()));
        assertEquals(1, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'event_changed'", "u", maybe.id()));
        assertEquals(0, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'event_changed'", "u", host.id()), "the editor is never notified");
        assertEquals(0, intOf("SELECT count(*) FROM irl.reminder_log WHERE event_id = :e", "e", UUID.fromString(id)), "reminders restart for the new time");
        assertEquals(200, patch("/v1/events/" + id, host, map("startsAt", Instant.now().plus(Duration.ofDays(6)))).status());
        assertEquals(1, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'event_changed'", "u", fan.id()), "deduplicated within the hour");
    }

    @Test
    void editingAnotherEventCannotChangeAnEndedOne() throws Exception {
        City city = newCity("end");
        TestUser admin = newUser("boss", "admin");
        UUID done = event(city).status("completed").at(Instant.now().minus(Duration.ofDays(3))).save();
        var response = patch("/v1/events/" + done, admin, map("description", "late edit"));
        assertEquals(409, response.status());
    }

    @Test
    void cancellingNotifiesAttendeesAndFollowsTheStatusRules() throws Exception {
        City city = newCity("can");
        TestUser host = newUser("host");
        UUID org = organizer(host, "Verified", true);
        TestUser fan = newUser("fan");
        TestUser stranger = newUser("stranger");
        Map<String, Object> m = body(city, title());
        m.put("organizerId", org);
        String id = post("/v1/events", host, m).json().get("id").asText();
        attend(UUID.fromString(id), fan, "going");
        assertEquals(400, post("/v1/events/" + id + "/cancel", host, map("reason", "x")).status());
        assertEquals(403, post("/v1/events/" + id + "/cancel", stranger, map("reason", "Rain stopped play")).status());
        var cancelled = post("/v1/events/" + id + "/cancel", host, map("reason", "The venue is flooded"));
        assertEquals(200, cancelled.status(), cancelled.body());
        assertEquals("cancelled", cancelled.json().get("status").asText());
        assertEquals("The venue is flooded", cancelled.json().get("cancelledReason").asText());
        assertEquals(1, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'event_cancelled'", "u", fan.id()));
        assertEquals(409, post("/v1/events/" + id + "/cancel", host, map("reason", "Again please")).status());
        assertEquals(200, get("/v1/events/" + id, null).status(), "a cancelled event stays visible so people see why");
        assertEquals(0, get("/v1/events?city=" + city.slug(), null).json().get("items").size(), "but it leaves listings");
        TestUser ana = newUser("ana");
        String pending = post("/v1/events", ana, body(city, title())).json().get("id").asText();
        assertEquals(409, post("/v1/events/" + pending + "/cancel", ana, map("reason", "Changed my mind")).status());
    }

    @Test
    void removingHidesTheEventFromEveryoneButStaff() throws Exception {
        City city = newCity("rem");
        TestUser host = newUser("host");
        TestUser staff = newUser("mod", "moderator");
        UUID org = organizer(host, "Verified", true);
        Map<String, Object> m = body(city, title());
        m.put("organizerId", org);
        String id = post("/v1/events", host, m).json().get("id").asText();
        assertEquals(403, delete("/v1/events/" + id, newUser("stranger")).status());
        assertEquals(204, delete("/v1/events/" + id, host).status());
        assertEquals(204, delete("/v1/events/" + id, host).status(), "removing twice is harmless");
        assertEquals(404, get("/v1/events/" + id, null).status());
        assertEquals("removed", get("/v1/events/" + id, staff).json().get("status").asText());
        assertEquals(409, patch("/v1/events/" + id, host, map("description", "zombie")).status());
    }

    // ------------------------------------------------------------------ reads

    @Test
    void anonymousDetailIsPubliclyCacheableWithAnEtag() throws Exception {
        City city = newCity("cache");
        UUID id = event(city).save();
        var first = get("/v1/events/" + id, null);
        assertEquals(200, first.status());
        assertEquals("public, max-age=30, stale-while-revalidate=120", first.header(HttpHeaders.CACHE_CONTROL));
        String vary = String.join(",", first.raw().getHeaders(HttpHeaders.VARY));
        assertTrue(vary.contains("Authorization"), vary);
        assertTrue(vary.contains("Accept-Language"), vary);
        String etag = first.header(HttpHeaders.ETAG);
        assertNotNull(etag);
        var revalidated = call(MockMvcRequestBuilders.get("/v1/events/" + id).header(HttpHeaders.IF_NONE_MATCH, etag), null, null);
        assertEquals(304, revalidated.status());
        TestUser ana = newUser("ana");
        var signedIn = get("/v1/events/" + id, ana);
        assertEquals("private, no-store", signedIn.header(HttpHeaders.CACHE_CONTROL));
        var withCoords = get("/v1/events/" + id + "?lat=" + city.lat() + "&lng=" + city.lng(), null);
        assertEquals("private, no-store", withCoords.header(HttpHeaders.CACHE_CONTROL));
    }

    @Test
    void distanceIsOnlyReturnedWhenTheRequestCarriesCoordinates() throws Exception {
        City city = newCity("dist");
        UUID id = event(city).where(city.lat() + 0.05, city.lng()).save();
        assertTrue(get("/v1/events/" + id, null).json().get("distanceKm").isNull());
        JsonNode near = get("/v1/events/" + id + "?lat=" + city.lat() + "&lng=" + city.lng(), null).json();
        assertEquals(5.6, near.get("distanceKm").asDouble(), 0.3);
        assertEquals(400, get("/v1/events/" + id + "?lat=12.9", null).status());
    }

    @Test
    void blockedViewersGetANotFound() throws Exception {
        City city = newCity("blk");
        TestUser author = newUser("author");
        TestUser viewer = newUser("viewer");
        UUID id = event(city).by(author).save();
        assertEquals(200, get("/v1/events/" + id, viewer).status());
        block(author, viewer);
        assertEquals(404, get("/v1/events/" + id, viewer).status());
        assertEquals(200, get("/v1/events/" + id, null).status());
        assertEquals(200, get("/v1/events/" + id, author).status());
    }

    @Test
    void hindiRequestsGetHindiCategoryAndPriceText() throws Exception {
        City city = newCity("hin");
        UUID id = event(city).category("comedy").free().save();
        var response = call(MockMvcRequestBuilders.get("/v1/events/" + id).header(HttpHeaders.ACCEPT_LANGUAGE, "hi"), null, null);
        assertEquals("कॉमेडी", response.json().get("category").get("name").asText());
        assertEquals("मुफ़्त", response.json().get("price").get("label").asText());
        assertEquals("Comedy", get("/v1/events/" + id, null).json().get("category").get("name").asText());
    }

    @Test
    void friendsGoingHonoursPrivacyAndBlocks() throws Exception {
        City city = newCity("frn");
        UUID id = event(city).save();
        TestUser me = newUser("me");
        TestUser pal1 = newUser("pal1");
        TestUser pal2 = newUser("pal2");
        TestUser hidden = newUser("hidden");
        TestUser blocked = newUser("blocked");
        TestUser stranger = newUser("stranger");
        for (TestUser pal : List.of(pal1, pal2, hidden, blocked)) {
            friends(me, pal);
            attend(id, pal, pal == pal2 ? "interested" : "going");
        }
        attend(id, stranger, "going");
        setProfile(hidden, "public", "private");
        block(me, blocked);
        JsonNode card = get("/v1/events/" + id, me).json();
        assertEquals(2, card.get("friendsGoing").get("count").asInt());
        List<String> sample = texts(card.get("friendsGoing").get("sample"), "id");
        assertTrue(sample.contains(pal1.id().toString()) && sample.contains(pal2.id().toString()));
        assertFalse(sample.contains(hidden.id().toString()));
        assertFalse(sample.contains(blocked.id().toString()));
        assertEquals(0, get("/v1/events/" + id, null).json().get("friendsGoing").get("count").asInt());
        assertTrue(get("/v1/events/" + id, null).json().get("me").isNull());
        assertEquals("going", get("/v1/events/" + id, pal1).json().get("me").get("attendance").asText());
        assertEquals(5, card.get("goingCount").asInt() + card.get("interestedCount").asInt());
    }

    @Test
    void similarEventsShareTheCategoryAndDateRangeAndExcludeHiddenOnes() throws Exception {
        City city = newCity("sim");
        UUID base = event(city).category("comedy").at(Instant.now().plus(Duration.ofDays(4))).save();
        UUID near = event(city).category("comedy").at(Instant.now().plus(Duration.ofDays(5))).save();
        UUID far = event(city).category("comedy").at(Instant.now().plus(Duration.ofDays(40))).save();
        UUID other = event(city).category("workshops").at(Instant.now().plus(Duration.ofDays(4))).save();
        UUID pending = event(city).category("comedy").status("pending_review").at(Instant.now().plus(Duration.ofDays(4))).save();
        UUID unlisted = event(city).category("comedy").visibility("unlisted").at(Instant.now().plus(Duration.ofDays(4))).save();
        UUID venue = venue(city, "Shared Stage", city.lat(), city.lng(), "theatre", 0.5);
        UUID sameVenueOne = event(city).category("workshops").venue(venue).save();
        UUID sameVenueTwo = event(city).category("comedy").venue(venue).at(Instant.now().plus(Duration.ofDays(60))).save();
        List<String> ids = texts(get("/v1/events/" + base + "/similar", null).json(), "id");
        assertTrue(ids.contains(near.toString()));
        assertFalse(ids.contains(base.toString()));
        assertFalse(ids.contains(pending.toString()));
        assertFalse(ids.contains(unlisted.toString()));
        assertFalse(ids.contains(other.toString()));
        assertFalse(ids.contains(far.toString()));
        List<String> venueIds = texts(get("/v1/events/" + sameVenueTwo + "/similar", null).json(), "id");
        assertTrue(venueIds.contains(sameVenueOne.toString()), "then the same venue");
        assertEquals(404, get("/v1/events/" + pending + "/similar", null).status());
    }
}
