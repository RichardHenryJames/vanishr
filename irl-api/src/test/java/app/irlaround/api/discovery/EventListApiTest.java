package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.catalog.CatalogService;
import app.irlaround.api.common.Db;
import app.irlaround.api.events.Cities;
import app.irlaround.api.model.Dtos.LatLng;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** GET /v1/events and GET /v1/events/map: filters, sorting, pagination, time-zone boundaries and visibility. */
class EventListApiTest extends DiscoveryTestSupport {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    @Autowired CatalogService catalog;
    @Autowired Cities cities;

    private List<String> ids(String query, TestUser user) throws Exception {
        var response = get("/v1/events?" + query, user);
        assertEquals(200, response.status(), response.body());
        return texts(response.json().get("items"), "id");
    }

    /** All ids over every page, and the number of pages. */
    private List<String> walk(String query, int expectedPages) throws Exception {
        List<String> seen = new ArrayList<>();
        String cursor = null;
        int pages = 0;
        do {
            var response = get("/v1/events?" + query + (cursor == null ? "" : "&cursor=" + cursor), null);
            assertEquals(200, response.status(), response.body());
            seen.addAll(texts(response.json().get("items"), "id"));
            cursor = response.json().get("nextCursor").isNull() ? null : response.json().get("nextCursor").asText();
            pages++;
        } while (cursor != null && pages < 20);
        assertEquals(expectedPages, pages);
        assertEquals(seen.size(), seen.stream().distinct().count(), "no event is on two pages: " + seen);
        return seen;
    }

    private static Instant days(double d) {
        return Instant.now().plus(Duration.ofMinutes((long) (d * 24 * 60))).truncatedTo(ChronoUnit.SECONDS);
    }

    @Test
    void dateOrderIsKeysetPagedAndStableWithTiedStartTimes() throws Exception {
        City city = newCity("ldate");
        Instant tie = days(3);
        List<String> expected = new ArrayList<>();
        UUID first = event(city).at(days(1)).save();
        List<UUID> tied = new ArrayList<>();
        for (int i = 0; i < 4; i++) tied.add(event(city).at(tie).save());
        UUID last = event(city).at(days(9)).save();
        expected.add(first.toString());
        tied.stream().map(UUID::toString).sorted().forEach(expected::add);
        expected.add(last.toString());
        assertEquals(expected, walk("city=" + city.slug() + "&sort=date&limit=2", 3));
        assertEquals(400, get("/v1/events?city=" + city.slug() + "&sort=date&cursor=%21%21", null).status());
    }

    @Test
    void popularOrderIsKeysetPagedWithTiedScores() throws Exception {
        City city = newCity("lpop");
        UUID top = event(city).counts(10, 0, 0, 0).save();           // 10
        UUID going = event(city).counts(0, 0, 3, 0).save();          // 9
        UUID tieA = event(city).counts(1, 1, 0, 0).save();           // 3
        UUID tieB = event(city).counts(3, 0, 0, 0).save();           // 3
        UUID tieC = event(city).counts(0, 0, 1, 0).save();           // 3
        UUID none = event(city).save();
        List<String> seen = walk("city=" + city.slug() + "&sort=popular&limit=2", 3);
        assertEquals(List.of(top.toString(), going.toString()), seen.subList(0, 2));
        assertEquals(java.util.stream.Stream.of(tieA, tieB, tieC).map(UUID::toString).sorted().toList(), seen.subList(2, 5));
        assertEquals(none.toString(), seen.get(5));
    }

    @Test
    void relevanceIsTheDefaultWithACityAndCarriesReasonsInTheRequestLanguage() throws Exception {
        City city = newCity("lrel");
        UUID soonAndBusy = event(city).at(days(0.1)).counts(20, 10, 10, 0).published(days(-1)).save();
        UUID quietAndFar = event(city).at(days(40)).published(days(-40)).save();
        UUID middle = event(city).at(days(5)).counts(1, 0, 0, 0).published(days(-10)).save();
        JsonNode page = get("/v1/events?city=" + city.slug() + "&limit=2", null).json();
        assertEquals(List.of(soonAndBusy.toString(), middle.toString()), texts(page.get("items"), "id"));
        List<String> reasons = texts(page.get("items").get(0).get("reasons"), null);
        assertEquals(2, reasons.size(), reasons.toString());
        assertTrue(reasons.stream().anyMatch(r -> r.equals("10 people are going")), reasons.toString());
        String next = page.get("nextCursor").asText();
        JsonNode second = get("/v1/events?city=" + city.slug() + "&limit=2&cursor=" + next, null).json();
        assertEquals(List.of(quietAndFar.toString()), texts(second.get("items"), "id"));
        assertTrue(second.get("nextCursor").isNull());
        var hindi = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/v1/events?city=" + city.slug())
                .header("Accept-Language", "hi"), null, null);
        assertTrue(texts(hindi.json().get("items").get(0).get("reasons"), null).contains("10 लोग जा रहे हैं"), hindi.body());
    }

    @Test
    void relevanceRanksInterestsAndFollowedPeopleForSignedInViewers() throws Exception {
        City city = newCity("lint");
        TestUser ana = newUser("ana");
        TestUser friend = newUser("friend");
        friends(ana, friend);
        String interest = db.value("SELECT id FROM irl.interests WHERE category_id = 'comedy' ORDER BY id LIMIT 1", Db.p(), String.class);
        db.update("INSERT INTO irl.user_interests (user_id, interest_id) VALUES (:u, :i)", Db.p("u", ana.id(), "i", interest));
        UUID music = event(city).category("music-concerts").at(days(3)).save();
        UUID comedy = event(city).category("comedy").at(days(3)).save();
        assertEquals(List.of(comedy.toString(), music.toString()), ids("city=" + city.slug(), ana));
        UUID followed = event(city).category("music-concerts").at(days(3)).save();
        attend(followed, friend, "going");
        JsonNode items = get("/v1/events?city=" + city.slug(), ana).json().get("items");
        JsonNode card = null;
        for (JsonNode n : items) if (n.get("id").asText().equals(followed.toString())) card = n;
        assertEquals("1 person you follow is interested", card.get("reasons").get(0).asText(), items.toString());
        assertEquals(1, card.get("friendsGoing").get("count").asInt());
    }

    @Test
    void distanceSortAndRadiusUseTheCallersPositionWithoutStoringIt() throws Exception {
        City city = newCity("ldist");
        UUID near = event(city).where(city.lat() + 0.001, city.lng()).save();
        UUID mid = event(city).where(city.lat() + 0.02, city.lng()).save();
        UUID far = event(city).where(city.lat() + 0.3, city.lng()).save();
        String here = "lat=" + city.lat() + "&lng=" + city.lng();
        var response = get("/v1/events?city=" + city.slug() + "&sort=distance&" + here, null);
        assertEquals(List.of(near.toString(), mid.toString(), far.toString()), texts(response.json().get("items"), "id"));
        assertEquals(2.2, response.json().get("items").get(1).get("distanceKm").asDouble(), 0.2);
        assertTrue(response.header("Cache-Control").contains("private"));
        assertEquals(List.of(near.toString(), mid.toString()), ids("city=" + city.slug() + "&sort=distance&radiusKm=5&" + here, null));
        assertEquals(List.of(near.toString(), mid.toString(), far.toString()), walk("city=" + city.slug() + "&sort=distance&limit=1&" + here, 3));
        JsonNode without = get("/v1/events?city=" + city.slug() + "&sort=date", null).json();
        assertTrue(without.get("items").get(0).get("distanceKm").isNull());
        assertEquals(400, get("/v1/events?city=" + city.slug() + "&sort=distance", null).status());
        assertEquals(400, get("/v1/events?city=" + city.slug() + "&radiusKm=5", null).status());
        assertEquals(400, get("/v1/events?city=" + city.slug() + "&lat=200&lng=0&sort=distance", null).status());
        assertEquals(400, get("/v1/events?city=" + city.slug() + "&lat=" + city.lat(), null).status());
    }

    @Test
    void todayAndTomorrowFollowTheCitysMidnight() throws Exception {
        City city = newCity("ltz");
        LocalDate today = LocalDate.now(IST);
        UUID lateToday = event(city).at(today.atTime(23, 30).atZone(IST).toInstant()).save();
        UUID earlyTomorrow = event(city).at(today.plusDays(1).atTime(0, 30).atZone(IST).toInstant()).save();
        assertEquals(List.of(lateToday.toString()), ids("city=" + city.slug() + "&when=today&sort=date", null));
        assertEquals(List.of(earlyTomorrow.toString()), ids("city=" + city.slug() + "&when=tomorrow&sort=date", null));
        assertEquals(List.of(lateToday.toString(), earlyTomorrow.toString()), ids("city=" + city.slug() + "&when=week&sort=date", null));

        ZoneId newYork = ZoneId.of("America/New_York");
        City abroad = newCity("lny", "America/New_York", 40.71, -74.0);
        LocalDate there = LocalDate.now(newYork);
        UUID lateThere = event(abroad).at(there.atTime(23, 30).atZone(newYork).toInstant()).save();
        UUID nextDayThere = event(abroad).at(there.plusDays(1).atTime(0, 30).atZone(newYork).toInstant()).save();
        assertEquals(List.of(lateThere.toString()), ids("city=" + abroad.slug() + "&when=today&sort=date", null));
        assertEquals(List.of(nextDayThere.toString()), ids("city=" + abroad.slug() + "&when=tomorrow&sort=date", null));
    }

    @Test
    void weekendRunsFromFridayEveningToSundayNight() throws Exception {
        City city = newCity("lwk");
        var window = app.irlaround.api.events.Windows.weekend(Instant.now(), IST);
        Instant insideStart = window.start().isAfter(Instant.now()) ? window.start() : Instant.now().plus(Duration.ofMinutes(5));
        UUID inside = event(city).at(window.end().minus(Duration.ofMinutes(10))).save();
        UUID atStart = event(city).at(insideStart).save();
        UUID after = event(city).at(window.end().plus(Duration.ofMinutes(10))).save();
        List<String> found = ids("city=" + city.slug() + "&when=weekend&sort=date", null);
        assertTrue(found.contains(inside.toString()) && found.contains(atStart.toString()), found.toString());
        assertFalse(found.contains(after.toString()));
        assertEquals(400, get("/v1/events?when=someday", null).status());
    }

    @Test
    void filtersByDateRangeCategoryPriceTextVenueAndOrganizer() throws Exception {
        City city = newCity("lflt");
        TestUser host = newUser("host");
        UUID organizer = organizer(host, "Filter Crew", true);
        UUID venue = venue(city, "Filter Hall", city.lat(), city.lng(), "theatre", 0.5);
        UUID free = event(city).category("music-concerts").title("Monsoon Ragas Evening").free().at(days(2)).venue(venue).save();
        UUID cheap = event(city).category("comedy").title("Standup Laughter Night").price("199", "499").at(days(4)).organizer(organizer).save();
        UUID costly = event(city).category("comedy").price("1499", null).at(days(6)).save();
        UUID extra = event(city).category("food-cafes").at(days(8)).save();
        db.update("INSERT INTO irl.event_categories (event_id, category_id) VALUES (:e, 'comedy')", Db.p("e", extra));
        String base = "city=" + city.slug() + "&sort=date";
        assertEquals(List.of(cheap.toString(), costly.toString(), extra.toString()), ids(base + "&category=comedy", null));
        assertEquals(List.of(free.toString()), ids(base + "&free=true", null));
        assertEquals(List.of(free.toString(), cheap.toString()), ids(base + "&priceMax=500", null));
        assertEquals(400, get("/v1/events?" + base + "&priceMax=-1", null).status());
        assertEquals(List.of(cheap.toString(), costly.toString()), ids(base + "&from=" + days(3) + "&to=" + days(7), null));
        assertEquals(400, get("/v1/events?" + base + "&from=" + days(7) + "&to=" + days(3), null).status());
        assertEquals(400, get("/v1/events?" + base + "&from=yesterday", null).status());
        assertEquals(List.of(free.toString()), ids(base + "&venueId=" + venue, null));
        assertEquals(List.of(cheap.toString()), ids(base + "&organizerId=" + organizer, null));
        assertEquals(List.of(free.toString()), ids("city=" + city.slug() + "&q=monsoon", null));
        assertEquals(List.of(cheap.toString()), ids("city=" + city.slug() + "&q=standup laugther nigt", null), "typos are tolerated");
        assertEquals(List.of(), ids("city=" + city.slug() + "&q=zzqqxx", null));
        assertEquals(0, ids("city=" + city.slug() + "&category=nope", null).size());
        assertEquals(400, get("/v1/events?sort=newest", null).status());
        assertEquals(404, get("/v1/events?city=no-such-city", null).status());
    }

    @Test
    void pageSizeDefaultsToTwentyAndIsCappedAtFifty() throws Exception {
        City city = newCity("llim");
        db.update("INSERT INTO irl.events (city_id, slug, title, primary_category_id, location, starts_at, status, published_at) SELECT :c, 'many-' || g, 'Many ' || g, 'comedy', "
                + "ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, now() + (g || ' hours')::interval, 'published', now() FROM generate_series(1, 55) g",
                Db.p("c", city.id(), "lat", city.lat(), "lng", city.lng()));
        assertEquals(20, ids("city=" + city.slug(), null).size());
        assertEquals(50, ids("city=" + city.slug() + "&sort=date&limit=500", null).size());
        assertEquals(1, ids("city=" + city.slug() + "&sort=date&limit=0", null).size());
    }

    @Test
    void searchTextWorksInHindiAndSearchEventsNeedsText() throws Exception {
        City city = newCity("lhi");
        UUID hindi = event(city).title("शास्त्रीय संगीत की शाम").description("बारिश के राग").save();
        event(city).title("Board Game Meetup").save();
        assertEquals(List.of(hindi.toString()), ids("city=" + city.slug() + "&q=संगीत", null));
        assertEquals(List.of(hindi.toString()), ids("city=" + city.slug() + "&q=शास्त्रीय सं", null));
        assertEquals(List.of(hindi.toString()), texts(get("/v1/search/events?city=" + city.slug() + "&q=बारिश", null).json().get("items"), "id"));
        assertEquals(400, get("/v1/search/events?city=" + city.slug(), null).status());
        assertEquals(400, get("/v1/search/events?city=" + city.slug() + "&q=!!!", null).status());
        assertEquals(200, get("/v1/events?city=" + city.slug() + "&q=" + "a".repeat(500), null).status(), "very long text is truncated, not an error");
    }

    @Test
    void communityEventsRespectCommunityPrivacy() throws Exception {
        City city = newCity("lcom");
        TestUser member = newUser("member");
        TestUser outsider = newUser("outsider");
        UUID open = community(city, "Open Circle", "public", member);
        UUID closed = community(city, "Closed Circle", "private", member);
        UUID inOpen = event(city).save();
        UUID inClosed = event(city).save();
        db.update("INSERT INTO irl.community_events (community_id, event_id) VALUES (:c, :e)", Db.p("c", open, "e", inOpen));
        db.update("INSERT INTO irl.community_events (community_id, event_id) VALUES (:c, :e)", Db.p("c", closed, "e", inClosed));
        assertEquals(List.of(inOpen.toString()), ids("communityId=" + open, null));
        assertEquals(List.of(), ids("communityId=" + closed, null));
        assertEquals(List.of(), ids("communityId=" + closed, outsider));
        assertEquals(List.of(inClosed.toString()), ids("communityId=" + closed, member));
    }

    private UUID community(City city, String name, String visibility, TestUser member) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.communities (id, city_id, slug, name, visibility) VALUES (:id, :c, :slug, :n, :v)",
                Db.p("id", id, "c", city.id(), "slug", "c-" + app.irlaround.api.common.Text.random("abcdefghjkmnpqrstuvwxyz", 10), "n", name, "v", visibility));
        db.update("INSERT INTO irl.community_members (community_id, user_id, role) VALUES (:c, :u, 'member')", Db.p("c", id, "u", member.id()));
        return id;
    }

    @Test
    void onlyPublishedPublicUpcomingEventsFromUnblockedAuthorsAreListed() throws Exception {
        City city = newCity("lvis");
        TestUser ana = newUser("ana");
        TestUser troll = newUser("troll");
        TestUser staff = newUser("mod", "moderator");
        UUID visible = event(city).save();
        UUID trolls = event(city).by(troll).at(days(3)).save();
        event(city).status("pending_review").save();
        event(city).status("draft").save();
        event(city).status("removed").save();
        event(city).status("cancelled").save();
        event(city).visibility("unlisted").save();
        event(city).at(days(-3)).ends(days(-3).plusSeconds(3600)).save();
        event(city).suggestion().save();
        UUID running = event(city).at(Instant.now().minus(Duration.ofHours(1))).ends(Instant.now().plus(Duration.ofHours(1))).save();
        assertEquals(List.of(running.toString(), visible.toString(), trolls.toString()), ids("city=" + city.slug() + "&sort=date", null));
        assertEquals(List.of(running.toString(), visible.toString(), trolls.toString()), ids("city=" + city.slug() + "&sort=date", staff),
                "moderation statuses never appear in lists, even for staff");
        block(ana, troll);
        assertEquals(List.of(running.toString(), visible.toString()), ids("city=" + city.slug() + "&sort=date", ana));
        assertEquals(java.util.Set.of(running.toString(), visible.toString()), java.util.Set.copyOf(ids("city=" + city.slug() + "&sort=popular", ana)));
    }

    @Test
    void anonymousListsAreCacheableAndSearchIsRateLimited() throws Exception {
        City city = newCity("lcache");
        event(city).save();
        var anonymous = get("/v1/events?city=" + city.slug(), null);
        assertEquals("public, max-age=30, stale-while-revalidate=120", anonymous.header("Cache-Control"));
        assertTrue(anonymous.raw().getHeaders("Vary").stream().anyMatch(v -> v.contains("Authorization")), anonymous.raw().getHeaders("Vary").toString());
        assertEquals("private, no-store", get("/v1/events?city=" + city.slug(), newUser("ana")).header("Cache-Control"));
        int limited = 0;
        for (int i = 0; i < 65; i++) if (get("/v1/events?city=" + city.slug() + "&q=test", null).status() == 429) limited++;
        assertEquals(5, limited);
    }

    // ------------------------------------------------------------------ map

    private String box(City city, double half) {
        return (city.lng() - half) + "," + (city.lat() - half) + "," + (city.lng() + half) + "," + (city.lat() + half);
    }

    @Test
    void mapShowsOnlyPinsInsideTheBoxWithFilters() throws Exception {
        City city = newCity("lmap");
        UUID inside = event(city).category("comedy").free().counts(5, 0, 0, 0).save();
        UUID insideToo = event(city).where(city.lat() + 0.005, city.lng() - 0.005).title("Map Jazz").price("200", null).save();
        event(city).where(city.lat() + 0.5, city.lng()).save();
        event(city).status("pending_review").save();
        JsonNode map = get("/v1/events/map?city=" + city.slug() + "&bbox=" + box(city, 0.02), null).json();
        assertEquals(2, map.get("total").asInt());
        assertFalse(map.get("truncated").asBoolean());
        assertEquals(inside.toString(), map.get("pins").get(0).get("id").asText(), "ranked: the saved one first");
        JsonNode pin = map.get("pins").get(1);
        assertEquals(insideToo.toString(), pin.get("id").asText());
        assertEquals("₹200 onwards", pin.get("priceLabel").asText());
        assertEquals(city.slug(), pin.get("citySlug").asText());
        assertEquals("comedy", map.get("pins").get(0).get("categoryId").asText());
        assertTrue(map.get("pins").get(0).get("isFree").asBoolean());
        assertEquals(city.lat() + 0.005, pin.get("location").get("lat").asDouble(), 1e-6);
        assertTrue(pin.get("coverUrl").isNull());
        assertEquals(1, get("/v1/events/map?city=" + city.slug() + "&category=comedy&bbox=" + box(city, 0.02), null).json().get("total").asInt());
        assertEquals(1, get("/v1/events/map?city=" + city.slug() + "&free=true&bbox=" + box(city, 0.02), null).json().get("total").asInt());
        assertEquals(1, get("/v1/events/map?city=" + city.slug() + "&q=jazz&bbox=" + box(city, 0.02), null).json().get("total").asInt());
        assertEquals(0, get("/v1/events/map?city=" + city.slug() + "&when=today&bbox=" + box(city, 0.02), null).json().get("total").asInt());
        String inBox = "/v1/events/map?city=" + city.slug() + "&bbox=" + box(city, 0.02);
        assertEquals(1, get(inBox + "&priceMax=100", null).json().get("total").asInt(), "free events pass a price limit");
        assertEquals(2, get(inBox + "&priceMax=200&from=" + days(1) + "&to=" + days(3), null).json().get("total").asInt());
        assertEquals(0, get(inBox + "&from=" + days(3), null).json().get("total").asInt());
        assertEquals(400, get(inBox + "&priceMax=-1", null).status());
        assertEquals(400, get(inBox + "&from=" + days(3) + "&to=" + days(1), null).status());
        for (String bad : List.of("", "1,2,3", "a,b,c,d", "10,10,5,20", "0,-100,1,1", "NaN,0,1,1"))
            assertEquals(400, get("/v1/events/map?bbox=" + bad, null).status(), bad);
        assertEquals(400, get("/v1/events/map", null).status());
    }

    @Test
    void standInPhotosAreSentAsBareLinksOnlyWhileSwitchedOn() throws Exception {
        City city = newCity("lstand");
        UUID standIn = UUID.randomUUID();
        db.update("INSERT INTO irl.media_assets (id, width, height, bytes, sha256, object_keys, stock) VALUES (:id, 4, 3, 1, 'stand-in', "
                + "CAST('{\"sm\":\"a-sm.jpg\",\"md\":\"a-md.jpg\",\"lg\":\"a-lg.jpg\"}' AS jsonb), true)", Db.p("id", standIn));
        UUID event = event(city).save();
        db.update("UPDATE irl.events SET cover_media_id = :m WHERE id = :e", Db.p("m", standIn, "e", event));
        TestUser host = newUser("host");
        String plan = post("/v1/plans", host, map("title", "Stand-in plan", "options", List.of(map("title", "Go", "eventId", event.toString())))).json().get("id").asText();
        String shared = "/v1/plans/shared/" + db.value("SELECT share_token FROM irl.squad_plans WHERE id = :id", Db.p("id", UUID.fromString(plan)), String.class);
        String map = "/v1/events/map?city=" + city.slug() + "&bbox=" + box(city, 0.02);
        assertTrue(get(map, null).json().at("/pins/0/coverUrl").isNull());
        assertTrue(get(shared, null).json().at("/options/0/coverUrl").isNull());
        try {
            db.update("UPDATE irl.app_settings SET value = 'true' WHERE key = 'standInPhotos'", Db.p());
            catalog.invalidate();
            assertTrue(get(map, null).json().at("/pins/0/coverUrl").asText().endsWith("a-sm.jpg"));
            assertTrue(get(shared, null).json().at("/options/0/coverUrl").asText().endsWith("a-md.jpg"));
        } finally {
            db.update("UPDATE irl.app_settings SET value = 'false' WHERE key = 'standInPhotos'", Db.p());
            catalog.invalidate();
        }
    }

    @Test
    void withoutACityTheTimeZoneComesFromTheVenueOrTheNearestCity() {
        City angeles = newCity("ltz", "America/Los_Angeles", 34.0522, -118.2437);
        UUID hall = venue(angeles, "Zone Hall", angeles.lat(), angeles.lng(), "theatre", 0.5);
        assertEquals(ZoneId.of("America/Los_Angeles"), cities.zoneFor(hall, null));
        assertEquals(ZoneId.of("America/Los_Angeles"), cities.zoneFor(null, new LatLng(34.1, -118.3)));
    }

    @Test
    void mapReturnsAtMostThreeHundredPinsAndSaysWhenThereAreMore() throws Exception {
        City city = newCity("lmap300");
        db.update("INSERT INTO irl.events (city_id, slug, title, primary_category_id, location, starts_at, status, published_at) SELECT :c, 'bulk-' || g, 'Bulk event ' || g, 'comedy', "
                + "ST_SetSRID(ST_MakePoint(:lng + (g % 20) * 0.0005, :lat + (g / 20) * 0.0005), 4326)::geography, now() + interval '2 days', 'published', now() - interval '40 days' "
                + "FROM generate_series(1, 305) g", Db.p("c", city.id(), "lat", city.lat(), "lng", city.lng()));
        UUID popular = event(city).counts(50, 20, 20, 5).published(days(-1)).save();
        JsonNode map = get("/v1/events/map?city=" + city.slug() + "&bbox=" + box(city, 0.05), null).json();
        assertEquals(306, map.get("total").asInt());
        assertEquals(300, map.get("pins").size());
        assertTrue(map.get("truncated").asBoolean());
        assertEquals(popular.toString(), map.get("pins").get(0).get("id").asText(), "the most relevant pins are kept");
    }
}
