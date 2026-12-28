package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

class VenuesApiTest extends DiscoveryTestSupport {
    private Map<String, Object> input(City city, String name) {
        Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("name", name);
        m.put("description", "A sample place.");
        m.put("cityId", city.id());
        m.put("address", "12 Test Road");
        m.put("locality", "Testville");
        m.put("location", map("lat", city.lat() + 0.01, "lng", city.lng() + 0.01));
        m.put("categoryIds", List.of("food-cafes"));
        m.put("kind", "venue");
        m.put("venueType", "cafe");
        return m;
    }

    private static String unique(String prefix) {
        return prefix + " " + Text.random("abcdefghjkmnpqrstuvwxyz", 8);
    }

    // ------------------------------------------------------------------ list

    @Test
    void popularVenuesPageWithAStableKeysetCursor() throws Exception {
        City city = newCity("vpop");
        double[] pops = {0.9, 0.8, 0.8, 0.8, 0.5, 0.5, 0.2};
        List<UUID> ids = new ArrayList<>();
        for (int i = 0; i < pops.length; i++) ids.add(venue(city, "Place " + i, city.lat() + i * 0.001, city.lng(), "cafe", pops[i]));
        List<String> seen = new ArrayList<>();
        String cursor = null;
        int pages = 0;
        do {
            JsonNode page = get("/v1/venues?city=" + city.slug() + "&limit=3" + (cursor == null ? "" : "&cursor=" + cursor), null).json();
            seen.addAll(texts(page.get("items"), "id"));
            cursor = page.get("nextCursor").isNull() ? null : page.get("nextCursor").asText();
            pages++;
        } while (cursor != null && pages < 10);
        assertEquals(7, seen.size());
        assertEquals(7, seen.stream().distinct().count(), "no venue appears on two pages, even with tied popularity");
        assertEquals(3, pages);
        assertEquals(ids.get(0).toString(), seen.get(0));
        assertEquals(ids.get(6).toString(), seen.get(6));
        assertEquals(400, get("/v1/venues?city=" + city.slug() + "&cursor=nonsense", null).status());
        assertEquals(404, get("/v1/venues?city=no-such-city", null).status());
    }

    @Test
    void filtersByTypeCategoryTextAndBoundingBox() throws Exception {
        City city = newCity("vflt");
        UUID cafe = venue(city, "Mango Corner", city.lat(), city.lng(), "cafe", 0.5);
        UUID restaurant = venue(city, "Saffron Table", city.lat() + 0.001, city.lng(), "restaurant", 0.4);
        UUID park = venue(city, "Green Lawns", city.lat() + 0.2, city.lng() + 0.2, "park", 0.9);
        UUID withCategory = venue(city, "Hobby Hub", city.lat(), city.lng() + 0.001, "other", 0.3);
        db.update("UPDATE irl.venues SET category_ids = ARRAY['food-cafes'] WHERE id = :v", Db.p("v", withCategory));
        assertEquals(List.of(cafe.toString()), texts(get("/v1/venues?city=" + city.slug() + "&type=cafe", null).json().get("items"), "id"));
        List<String> food = texts(get("/v1/venues?city=" + city.slug() + "&category=food-cafes", null).json().get("items"), "id");
        assertTrue(food.containsAll(List.of(cafe.toString(), restaurant.toString(), withCategory.toString())), "by venue type's category or explicit category: " + food);
        assertFalse(food.contains(park.toString()));
        assertEquals(List.of(park.toString()), texts(get("/v1/venues?city=" + city.slug() + "&q=lawns", null).json().get("items"), "id"));
        String box = (city.lng() - 0.01) + "," + (city.lat() - 0.01) + "," + (city.lng() + 0.01) + "," + (city.lat() + 0.01);
        List<String> inBox = texts(get("/v1/venues?city=" + city.slug() + "&bbox=" + box, null).json().get("items"), "id");
        assertTrue(inBox.contains(cafe.toString()) && !inBox.contains(park.toString()));
        assertEquals(400, get("/v1/venues?bbox=1,2,3", null).status());
        assertEquals(0, get("/v1/venues?city=" + city.slug() + "&type=nope", null).json().get("items").size());
    }

    @Test
    void nearbyVenuesAreOrderedByDistanceWithinTheRadius() throws Exception {
        City city = newCity("vnear");
        UUID closest = venue(city, "Closest", city.lat() + 0.001, city.lng(), "cafe", 0.1);
        UUID middle = venue(city, "Middle", city.lat() + 0.02, city.lng(), "cafe", 0.9);
        UUID far = venue(city, "Far", city.lat() + 0.3, city.lng(), "cafe", 0.99);
        JsonNode result = get("/v1/venues?city=" + city.slug() + "&lat=" + city.lat() + "&lng=" + city.lng() + "&sort=distance&radiusKm=10", null).json();
        assertEquals(List.of(closest.toString(), middle.toString()), texts(result.get("items"), "id"));
        assertTrue(result.get("items").get(0).get("distanceKm").asDouble() < 0.5);
        assertEquals(2.2, result.get("items").get(1).get("distanceKm").asDouble(), 0.2);
        JsonNode byDefault = get("/v1/venues?city=" + city.slug() + "&lat=" + city.lat() + "&lng=" + city.lng(), null).json();
        assertEquals(closest.toString(), byDefault.get("items").get(0).get("id").asText(), "coordinates switch the default order to distance");
        assertEquals(400, get("/v1/venues?city=" + city.slug() + "&sort=distance", null).status());
        assertEquals(400, get("/v1/venues?city=" + city.slug() + "&sort=loudest", null).status());
        assertTrue(texts(get("/v1/venues?city=" + city.slug() + "&lat=" + city.lat() + "&lng=" + city.lng() + "&radiusKm=100", null).json().get("items"), "id").contains(far.toString()));
    }

    @Test
    void textSearchToleratesTyposAndWorksInHindi() throws Exception {
        City city = newCity("vtxt");
        UUID lotus = venue(city, "Lotus Terrace Zephyr", city.lat(), city.lng(), "restaurant", 0.5);
        UUID hindi = venue(city, java.text.Normalizer.normalize("नीम पेड़ कैफ़े", java.text.Normalizer.Form.NFC), city.lat(), city.lng() + 0.001, "cafe", 0.5);
        UUID other = venue(city, "Quarry Works", city.lat(), city.lng() + 0.002, "cafe", 0.5);
        assertEquals(List.of(lotus.toString()), texts(get("/v1/venues?city=" + city.slug() + "&q=lotas+terrace+zefyr", null).json().get("items"), "id"), "typos");
        assertEquals(List.of(lotus.toString()), texts(get("/v1/venues?city=" + city.slug() + "&q=zeph", null).json().get("items"), "id"), "prefix on the last word");
        // MockMvc percent-encodes the URI itself, so the raw text is passed
        assertEquals(List.of(hindi.toString()), texts(get("/v1/venues?city=" + city.slug() + "&q=नीम", null).json().get("items"), "id"));
        assertEquals(List.of(hindi.toString()), texts(get("/v1/venues?city=" + city.slug() + "&q=नीम पेड़ कैफ", null).json().get("items"), "id"));
        assertEquals(0, get("/v1/venues?city=" + city.slug() + "&q=%25%27%3B--", null).json().get("items").size(), "symbols are harmless");
        assertNotNull(other);
    }

    // ------------------------------------------------------------------ detail

    @Test
    void detailCarriesTypeAttributionOpeningHoursCountsAndUpcomingEvents() throws Exception {
        City city = newCity("vdet");
        UUID id = venue(city, "Osm Corner", city.lat(), city.lng(), "cafe", 0.6, "active", "osm");
        db.update("UPDATE irl.venues SET opening_hours_raw = 'Mo-Fr 09:00-18:00', description = 'Corner cafe' WHERE id = :v", Db.p("v", id));
        TestUser a = newUser("a"), b = newUser("b"), c = newUser("c"), d = newUser("d");
        String today = "(now() AT TIME ZONE 'Asia/Kolkata')::date";
        for (var visit : List.of(new Object[]{a, "0", "public"}, new Object[]{b, "6", "private"}, new Object[]{c, "7", "public"}, new Object[]{d, "-1", "public"})) {
            db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, visibility) VALUES (:v, :u, " + today + " + :d::int, :vis)",
                    Db.p("v", id, "u", ((TestUser) visit[0]).id(), "d", visit[1], "vis", visit[2]));
        }
        event(city).venue(id).at(Instant.now().plus(Duration.ofDays(2))).save();
        event(city).venue(id).at(Instant.now().plus(Duration.ofDays(3))).status("pending_review").save();
        UUID org = organizer(newUser("host"), "Venue Team", true);
        db.update("INSERT INTO irl.venue_organizers (venue_id, organizer_id) VALUES (:v, :o)", Db.p("v", id, "o", org));
        JsonNode v = get("/v1/venues/" + id, null).json();
        assertEquals("cafe", v.get("venueType").asText());
        assertEquals("© OpenStreetMap contributors", v.get("attribution").asText());
        assertEquals("Mo-Fr 09:00-18:00", v.get("openingHours").get("raw").asText());
        assertEquals("from OpenStreetMap, may be out of date", v.get("openingHours").get("source").asText());
        assertEquals(2, v.get("goingThisWeek").asInt(), "today and today+6 count, every visibility; yesterday and +7 do not");
        assertEquals(1, v.get("upcomingCount").asInt());
        assertEquals(1, v.get("upcoming").size());
        assertEquals("Venue Team", v.get("organizers").get(0).get("name").asText());
        assertFalse(v.get("canEdit").asBoolean());
        assertEquals("Corner cafe", v.get("description").asText());
        JsonNode bySlug = get("/v1/cities/" + city.slug() + "/venues/" + v.get("slug").asText(), null).json();
        assertEquals(id.toString(), bySlug.get("id").asText());
        assertEquals(404, get("/v1/cities/" + city.slug() + "/venues/nope", null).status());
        assertEquals(404, get("/v1/venues/" + UUID.randomUUID(), null).status());
        JsonNode card = get("/v1/venues?city=" + city.slug(), null).json().get("items").get(0);
        assertEquals(2, card.get("goingThisWeek").asInt());
        assertEquals("cafe", card.get("venueType").asText());
        assertTrue(card.get("distanceKm").isNull());
    }

    @Test
    void userMadeVenuesHaveNoAttributionOrHours() throws Exception {
        City city = newCity("vdet2");
        UUID id = venue(city, "Home Grown", city.lat(), city.lng(), "bar", 0.2);
        JsonNode v = get("/v1/venues/" + id, null).json();
        assertTrue(v.get("attribution").isNull());
        assertTrue(v.get("openingHours").isNull());
        assertEquals(0, v.get("goingThisWeek").asInt());
        assertEquals(0, v.get("upcomingCount").asInt());
    }

    @Test
    void pendingAndHiddenVenuesAreOnlyVisibleToTheirOwnersAndStaff() throws Exception {
        City city = newCity("vhid");
        TestUser creator = newUser("creator");
        TestUser staff = newUser("mod", "moderator");
        UUID pending = venue(city, "Pending Place", city.lat(), city.lng(), "cafe", 0.5, "pending_review", "user");
        db.update("UPDATE irl.venues SET created_by = :u WHERE id = :v", Db.p("u", creator.id(), "v", pending));
        assertEquals(404, get("/v1/venues/" + pending, null).status());
        assertEquals(404, get("/v1/venues/" + pending, newUser("stranger")).status());
        assertEquals(200, get("/v1/venues/" + pending, creator).status());
        assertEquals(200, get("/v1/venues/" + pending, staff).status());
        assertEquals(0, get("/v1/venues?city=" + city.slug(), creator).json().get("items").size(), "lists only show active venues");
    }

    // ------------------------------------------------------------------ create and update

    @Test
    void aVerifiedOrganizerMemberCreatesAnActiveVenueAndAnUnverifiedOneWaitsForReview() throws Exception {
        City city = newCity("vcre");
        TestUser host = newUser("host");
        TestUser newbie = newUser("newbie");
        UUID verified = organizer(host, "Verified Venue Team", true);
        UUID unverified = organizer(newbie, "New Team", false);
        Map<String, Object> a = input(city, unique("Active Place"));
        a.put("organizerId", verified);
        var created = post("/v1/venues", host, a);
        assertEquals(201, created.status(), created.body());
        assertEquals("cafe", created.json().get("venueType").asText());
        assertTrue(created.json().get("canEdit").asBoolean());
        assertEquals(200, get("/v1/venues/" + created.json().get("id").asText(), null).status());
        assertEquals(verified.toString(), created.json().get("organizers").get(0).get("id").asText());
        Map<String, Object> b = input(city, unique("Waiting Place"));
        b.put("organizerId", unverified);
        var waiting = post("/v1/venues", newbie, b);
        assertEquals(201, waiting.status(), waiting.body());
        assertEquals(404, get("/v1/venues/" + waiting.json().get("id").asText(), null).status());
        assertEquals(200, get("/v1/venues/" + waiting.json().get("id").asText(), newbie).status());
        assertEquals("pending_review", db.value("SELECT status FROM irl.venues WHERE id = :v", Db.p("v", UUID.fromString(waiting.json().get("id").asText())), String.class));
        assertEquals("user", db.value("SELECT source FROM irl.venues WHERE id = :v", Db.p("v", UUID.fromString(created.json().get("id").asText())), String.class));
    }

    @Test
    void venueCreationRulesAreEnforced() throws Exception {
        City city = newCity("vrul");
        TestUser host = newUser("host");
        TestUser stranger = newUser("stranger");
        UUID org = organizer(host, "Rules Team", true);
        Map<String, Object> ok = input(city, unique("Rules Place"));
        ok.put("organizerId", org);
        assertEquals(401, post("/v1/venues", null, ok).status());
        assertEquals(400, post("/v1/venues", stranger, ok).status(), "not a member of that organiser");
        Map<String, Object> noOrg = input(city, unique("No Organizer"));
        assertTrue(post("/v1/venues", host, noOrg).json().get("error").get("fields").has("organizerId"));
        Map<String, Object> bad = input(city, "x");
        bad.put("organizerId", org);
        bad.put("kind", "castle");
        bad.put("venueType", "spaceport");
        bad.put("website", "ftp://nope");
        bad.put("categoryIds", List.of("not-a-category"));
        bad.put("location", map("lat", 28.6, "lng", 77.2));
        var response = post("/v1/venues", host, bad);
        assertEquals(400, response.status());
        for (String f : List.of("name", "kind", "venueType", "website", "categoryIds", "location"))
            assertTrue(response.json().get("error").get("fields").has(f), f + " in " + response.json());
        String name = unique("Twin Place");
        Map<String, Object> first = input(city, name);
        first.put("organizerId", org);
        assertEquals(201, post("/v1/venues", host, first).status());
        var duplicate = post("/v1/venues", host, first);
        assertEquals(409, duplicate.status());
        assertEquals("duplicate", duplicate.json().get("error").get("code").asText());
        TestUser staff = newUser("boss", "admin");
        var byStaff = post("/v1/venues", staff, input(city, unique("Staff Place")));
        assertEquals(201, byStaff.status(), byStaff.body());
        assertEquals("admin", db.value("SELECT source FROM irl.venues WHERE id = :v", Db.p("v", UUID.fromString(byStaff.json().get("id").asText())), String.class));
        assertEquals(400, post("/v1/venues", host, "{\"nonsense\":1}").status());
    }

    @Test
    void venueCreationIsRateLimited() throws Exception {
        City city = newCity("vlim");
        TestUser host = newUser("host");
        UUID org = organizer(host, "Busy Team", true);
        for (int i = 0; i < 10; i++) {
            Map<String, Object> m = input(city, unique("Busy Place"));
            m.put("organizerId", org);
            m.put("location", map("lat", city.lat() + 0.01 + i * 0.01, "lng", city.lng()));
            assertEquals(201, post("/v1/venues", host, m).status());
        }
        Map<String, Object> m = input(city, unique("One Too Many"));
        m.put("organizerId", org);
        assertEquals(429, post("/v1/venues", host, m).status());
    }

    @Test
    void onlyTheTeamCanUpdateAVenueAndPublicSourcesAreProtected() throws Exception {
        City city = newCity("vupd");
        TestUser host = newUser("host");
        TestUser teammate = newUser("mate");
        TestUser stranger = newUser("stranger");
        TestUser staff = newUser("boss", "admin");
        UUID org = organizer(host, "Update Team", true);
        addMember(org, teammate);
        Map<String, Object> m = input(city, unique("Editable"));
        m.put("organizerId", org);
        String id = post("/v1/venues", host, m).json().get("id").asText();
        assertEquals(403, patch("/v1/venues/" + id, stranger, map("description", "x")).status());
        assertEquals(401, patch("/v1/venues/" + id, null, map("description", "x")).status());
        var ok = patch("/v1/venues/" + id, teammate, map("description", "Updated by a teammate", "venueType", "bar"));
        assertEquals(200, ok.status(), ok.body());
        assertEquals("Updated by a teammate", ok.json().get("description").asText());
        assertEquals("bar", ok.json().get("venueType").asText());
        assertEquals(400, patch("/v1/venues/" + id, host, map("cityId", UUID.randomUUID())).status());
        assertEquals(400, patch("/v1/venues/" + id, host, map("status", "active")).status());
        assertEquals(400, patch("/v1/venues/" + id, host, map("name", "x")).status());
        UUID osm = venue(city, "Osm Place", city.lat(), city.lng(), "cafe", 0.5, "active", "osm");
        assertEquals(403, patch("/v1/venues/" + osm, stranger, map("description", "x")).status());
        assertEquals(200, patch("/v1/venues/" + osm, staff, map("description", "Corrected by staff")).status());
        UUID hidden = venue(city, "Hidden", city.lat(), city.lng(), "cafe", 0.5, "hidden", "user");
        assertEquals(404, patch("/v1/venues/" + hidden, stranger, map("description", "x")).status());
    }
}
