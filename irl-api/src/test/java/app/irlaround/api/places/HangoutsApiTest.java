package app.irlaround.api.places;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** GET /v1/hangouts: sorts, filters, anonymous and signed-in views, cursors. */
class HangoutsApiTest extends PlacesIntegrationTest {
    void visit(TestUser user, UUID venue, LocalDate date, String visibility) {
        db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, visibility) VALUES (:v, :u, :d, :vis) ON CONFLICT DO NOTHING",
                Db.p("v", venue, "u", user.id(), "d", date, "vis", visibility));
    }

    void crowd(UUID venue, LocalDate date, int people) {
        for (int i = 0; i < people; i++) visit(newUser("crowd"), venue, date, "private");
    }

    List<String> names(Result result) {
        assertEquals(200, result.status(), result.body());
        List<String> out = new ArrayList<>();
        result.json().get("items").forEach(i -> out.add(i.get("name").asText()));
        return out;
    }

    Result list(UUID city, String query, TestUser viewer) throws Exception {
        return get("/v1/hangouts?city=" + citySlug(city) + (query.isEmpty() ? "" : "&" + query), viewer);
    }

    @Test
    void popularRanksByPopularityAndPeopleGoingOnTheDateLiftAPlace() throws Exception {
        UUID city = newCity(IST);
        newVenue(city, "Alpha Place", "cafe", 0.50);
        newVenue(city, "Bravo Place", "cafe", 0.45);
        UUID c = newVenue(city, "Charlie Place", "cafe", 0.30);
        newVenue(city, "Delta Place", "cafe", 0.10);
        LocalDate today = today(IST);
        assertEquals(List.of("Alpha Place", "Bravo Place", "Charlie Place", "Delta Place"), names(list(city, "", null)));
        crowd(c, today.plusDays(2), 20);
        assertEquals(List.of("Alpha Place", "Bravo Place", "Charlie Place", "Delta Place"), names(list(city, "", null)), "nobody is going today, so nothing changes");
        List<String> lifted = names(list(city, "date=" + today.plusDays(2), null));
        assertEquals(List.of("Charlie Place", "Alpha Place", "Bravo Place", "Delta Place"), lifted, "20 people going on the date lift Charlie above the more popular places");
        JsonNode first = list(city, "date=" + today.plusDays(2), null).json().get("items").get(0);
        assertEquals(20, first.get("going").get("count").asInt());
        assertEquals(today.plusDays(2).toString(), first.get("going").get("date").asText());
        assertEquals(0, first.get("going").get("friends").get("count").asInt());
        assertEquals(List.of(), ids(first.get("going").get("friends").get("sample")));
    }

    @Test
    void goingSortListsOnlyPlacesWithPeopleGoingMostFirst() throws Exception {
        UUID city = newCity(IST);
        UUID a = newVenue(city, "Few Going", "cafe", 0.9);
        UUID b = newVenue(city, "Many Going", "cafe", 0.1);
        newVenue(city, "Nobody Going", "cafe", 0.99);
        UUID tied = newVenue(city, "Tied Popular", "cafe", 0.6);
        UUID tied2 = newVenue(city, "Tied Quiet", "cafe", 0.2);
        LocalDate today = today(IST);
        crowd(a, today, 2);
        crowd(b, today, 5);
        crowd(tied, today, 2);
        crowd(tied2, today, 2);
        crowd(b, today.plusDays(1), 1);
        assertEquals(List.of("Many Going", "Few Going", "Tied Popular", "Tied Quiet"), names(list(city, "sort=going", null)), "most first, popularity breaks ties");
        assertEquals(List.of("Many Going"), names(list(city, "sort=going&date=" + today.plusDays(1), null)));
        assertEquals(List.of(), names(list(city, "sort=going&date=" + today.plusDays(9), null)));
        assertEquals(List.of("Many Going"), names(list(city, "sort=going&q=many", null)));
        assertEquals(5, list(city, "sort=going", null).json().get("items").get(0).get("going").get("count").asInt());
    }

    @Test
    void distanceSortNeedsCoordinatesAndOrdersNearestFirst() throws Exception {
        UUID city = newCity(IST);
        newVenue(city, "Far", "cafe", 0.9, 13.0300, 77.5946);    // about 6.5 km north
        newVenue(city, "Near", "cafe", 0.1, 12.9730, 77.5946);   // about 0.2 km
        newVenue(city, "Middle", "cafe", 0.5, 12.9900, 77.5946); // about 2 km
        newVenue(city, "Very Far", "cafe", 0.7, 13.4000, 77.5946); // about 47 km
        assertEquals(400, list(city, "sort=distance", null).status(), "distance sorting needs lat and lng");
        assertEquals("validation_failed", list(city, "sort=distance&lat=12.9716", null).json().at("/error/code").asText());
        Result result = list(city, "sort=distance&lat=12.9716&lng=77.5946", null);
        assertEquals(List.of("Near", "Middle", "Far"), names(result), "inside the default 10 km, nearest first");
        JsonNode items = result.json().get("items");
        assertEquals(0.2, items.get(0).get("distanceKm").asDouble(), 0.1);
        assertEquals(2.0, items.get(1).get("distanceKm").asDouble(), 0.1);
        assertEquals(6.5, items.get(2).get("distanceKm").asDouble(), 0.15);
        assertEquals(List.of("Near", "Middle"), names(list(city, "sort=distance&lat=12.9716&lng=77.5946&radiusKm=3", null)));
        assertEquals(List.of("Near", "Middle", "Far", "Very Far"), names(list(city, "sort=distance&lat=12.9716&lng=77.5946&radiusKm=60", null)));
        assertEquals(400, list(city, "sort=distance&lat=12.9716&lng=77.5946&radiusKm=0", null).status());
        assertEquals(400, list(city, "sort=distance&lat=12.9716&lng=77.5946&radiusKm=500", null).status());
        assertEquals(400, list(city, "sort=distance&lat=200&lng=77.5946", null).status());
        assertEquals("private, no-store", result.header("Cache-Control"), "anything with coordinates is never cached");
    }

    @Test
    void distancesAreOnlyReturnedWhenCoordinatesWereSent() throws Exception {
        UUID city = newCity(IST);
        newVenue(city, "Some Place", "cafe", 0.5, 12.98, 77.60);
        assertTrue(list(city, "", null).json().get("items").get(0).get("distanceKm").isNull());
        JsonNode with = list(city, "lat=12.9716&lng=77.5946", null).json().get("items").get(0);
        assertFalse(with.get("distanceKm").isNull());
        assertEquals(1.1, with.get("distanceKm").asDouble(), 0.2);
    }

    @Test
    void photoKeepsOnlyPlacesWithARealPhoto() throws Exception {
        UUID city = newCity(IST);
        UUID real = newVenue(city, "Real Picture", "cafe", 0.2);
        UUID standIn = newVenue(city, "Stand In", "cafe", 0.9);
        newVenue(city, "No Picture", "cafe", 0.8);
        cover(real, false);
        cover(standIn, true);
        assertEquals(List.of("Real Picture"), names(list(city, "photo=true", null)));
        assertEquals(List.of("Stand In", "No Picture", "Real Picture"), names(list(city, "", null)));
    }

    private void cover(UUID venue, boolean stock) {
        UUID media = UUID.randomUUID();
        db.update("INSERT INTO irl.media_assets (id, width, height, bytes, sha256, object_keys, stock) VALUES (:id, 4, 3, 1, :sha, "
                        + "CAST('{\"sm\":\"a-sm.jpg\",\"md\":\"a-md.jpg\",\"lg\":\"a-lg.jpg\"}' AS jsonb), :stock)",
                Db.p("id", media, "sha", media.toString(), "stock", stock));
        db.update("UPDATE irl.venues SET cover_media_id = :m WHERE id = :v", Db.p("m", media, "v", venue));
    }

    @Test
    void filtersByTypeCategoryAndText() throws Exception {
        UUID city = newCity(IST);
        newVenue(city, "Coffee Lab", "cafe", 0.9);
        newVenue(city, "Brew Cafe", "cafe", 0.8);
        UUID pub = newVenue(city, "Hop Pub", "pub", 0.7);
        UUID park = newVenue(city, "Green Park", "park", 0.6);
        db.update("UPDATE irl.venues SET category_ids = '{nightlife}' WHERE id = :v", Db.p("v", pub));
        db.update("UPDATE irl.venues SET category_ids = '{free-activities}' WHERE id = :v", Db.p("v", park));
        newVenue(city, "100% Juice_Bar", "dessert", 0.3);

        assertEquals(List.of("Coffee Lab", "Brew Cafe"), names(list(city, "type=cafe", null)));
        assertEquals(List.of("Hop Pub", "Green Park"), names(list(city, "type=pub,park", null)));
        assertEquals(List.of("Hop Pub"), names(list(city, "category=nightlife", null)));
        assertEquals(Set.of("Hop Pub", "Green Park"), new HashSet<>(names(list(city, "category=nightlife,free-activities", null))));
        assertEquals(List.of("Coffee Lab"), names(list(city, "q=coffee", null)));
        assertEquals(List.of("Coffee Lab"), names(list(city, "q=cof", null)), "prefix match");
        assertEquals(List.of("Coffee Lab"), names(list(city, "q=ffee+la", null)), "substring of the name");
        assertEquals(List.of("Coffee Lab"), names(list(city, "q=LAB", null)), "case does not matter");
        assertEquals(List.of(), names(list(city, "q=nothing-like-this", null)));
        assertEquals(List.of("100% Juice_Bar"), names(typed(city, "100%")), "a percent sign is just a character");
        assertEquals(List.of("100% Juice_Bar"), names(list(city, "q=juice_bar", null)));
        assertEquals(List.of("Brew Cafe"), names(list(city, "type=cafe&q=brew", null)), "filters combine");
        assertEquals(List.of(), names(list(city, "type=park&q=brew", null)));
        assertEquals(400, list(city, "type=spaceship", null).status());
        assertEquals(400, list(city, "type=cafe;drop", null).status());
        assertEquals(400, list(city, "category=a,b,c,d,e,f,g,h,i,j,k", null).status());
        assertEquals(400, list(city, "q=" + "x".repeat(101), null).status());
        assertEquals(5, names(typed(city, "%%%")).size(), "a query without letters or digits is ignored");
    }

    /** The text exactly as typed; a query written into the path would be percent-encoded a second time. */
    Result typed(UUID city, String q) throws Exception {
        return call(MockMvcRequestBuilders.get("/v1/hangouts").param("city", citySlug(city)).param("q", q), null, null);
    }

    @Test
    void anonymousAndSignedInViewersSeeTheirOwnFriends() throws Exception {
        UUID city = newCity(IST);
        UUID venue = newVenue(city, "Friends Place", "cafe", 0.5);
        LocalDate today = today(IST);
        TestUser viewer = newUser("viewer");
        TestUser pal = newUser("pal");
        TestUser privatePal = newUser("privatepal");
        TestUser blockedPal = newUser("blockedpal");
        TestUser stranger = newUser("stranger");
        for (TestUser f : List.of(pal, privatePal, blockedPal)) friends(viewer, f);
        block(viewer, blockedPal);
        visit(pal, venue, today, "followers");
        visit(privatePal, venue, today, "private");
        visit(blockedPal, venue, today, "public");
        visit(stranger, venue, today, "public");

        JsonNode anonymous = list(city, "", null).json().get("items").get(0).get("going");
        assertEquals(4, anonymous.get("count").asInt());
        assertEquals(0, anonymous.get("friends").get("count").asInt());
        assertEquals("public, max-age=30, stale-while-revalidate=120", list(city, "", null).header("Cache-Control"));

        Result signedIn = list(city, "", viewer);
        assertEquals("private, no-store", signedIn.header("Cache-Control"));
        JsonNode going = signedIn.json().get("items").get(0).get("going");
        assertEquals(4, going.get("count").asInt(), "the total counts everyone, even private and blocked entries");
        assertEquals(1, going.get("friends").get("count").asInt(), "only the visible, unblocked person the viewer follows");
        assertEquals(pal.id().toString(), going.get("friends").get("sample").get(0).get("id").asText());
        assertTrue(signedIn.raw().getHeaders("Vary").contains("Authorization, Accept-Language"), signedIn.raw().getHeaders("Vary").toString());

        JsonNode asStranger = list(city, "", stranger).json().get("items").get(0).get("going");
        assertEquals(0, asStranger.get("friends").get("count").asInt());
        assertNotNull(venue);
    }

    @Test
    void cardsSayWhetherTheViewerIsGoingThere() throws Exception {
        UUID city = newCity(IST);
        UUID venue = newVenue(city, "My Place", "cafe", 0.9);
        newVenue(city, "Other Place", "cafe", 0.1);
        LocalDate today = today(IST);
        TestUser viewer = newUser("viewer");
        visit(viewer, venue, today.plusDays(2), "private");

        JsonNode anonymous = list(city, "date=" + today.plusDays(2), null).json().get("items").get(0);
        assertFalse(anonymous.get("viewerGoing").asBoolean());
        assertTrue(anonymous.get("viewerDate").isNull());
        JsonNode items = list(city, "date=" + today.plusDays(2), viewer).json().get("items");
        assertTrue(items.get(0).get("viewerGoing").asBoolean());
        assertEquals(today.plusDays(2).toString(), items.get(0).get("viewerDate").asText());
        assertFalse(items.get(1).get("viewerGoing").asBoolean());
        assertFalse(list(city, "", viewer).json().get("items").get(0).get("viewerGoing").asBoolean(), "not going today");
    }

    @Test
    void cursorsPageThroughEveryPlaceOnceInStableOrder() throws Exception {
        UUID city = newCity(IST);
        for (int i = 0; i < 25; i++) newVenue(city, String.format("Paged Place %02d", i), "cafe", 0.99 - i * 0.01);
        List<String> seen = new ArrayList<>();
        String cursor = null;
        int pages = 0;
        do {
            Result page = list(city, "limit=10" + (cursor == null ? "" : "&cursor=" + cursor), null);
            assertEquals(200, page.status(), page.body());
            page.json().get("items").forEach(i -> seen.add(i.get("name").asText()));
            cursor = page.json().get("nextCursor").isNull() ? null : page.json().get("nextCursor").asText();
            pages++;
        } while (cursor != null && pages < 10);
        assertEquals(3, pages);
        assertEquals(25, seen.size());
        assertEquals(25, new HashSet<>(seen).size(), "no place twice");
        List<String> sorted = new ArrayList<>(seen);
        java.util.Collections.sort(sorted);
        assertEquals(sorted, seen, "popularity order, which is name order here");
        assertEquals(400, list(city, "cursor=garbage", null).status());
        assertEquals(400, list(city, "cursor=" + java.util.Base64.getUrlEncoder().withoutPadding().encodeToString("o|99999".getBytes()), null).status());
        assertEquals(25, list(city, "limit=500", null).json().get("items").size());
    }

    @Test
    void cursorsAlsoPageDistanceAndGoingSorts() throws Exception {
        UUID city = newCity(IST);
        LocalDate today = today(IST);
        for (int i = 0; i < 12; i++) {
            UUID venue = newVenue(city, String.format("Sorted Place %02d", i), "cafe", 0.5, 12.97 + i * 0.002, 77.59);
            crowd(venue, today, 12 - i);
        }
        for (String sort : List.of("distance&lat=12.97&lng=77.59", "going")) {
            List<String> all = names(list(city, "sort=" + sort + "&limit=50", null));
            List<String> paged = new ArrayList<>();
            String cursor = null;
            do {
                Result page = list(city, "sort=" + sort + "&limit=5" + (cursor == null ? "" : "&cursor=" + cursor), null);
                paged.addAll(names(page));
                cursor = page.json().get("nextCursor").isNull() ? null : page.json().get("nextCursor").asText();
            } while (cursor != null);
            assertEquals(12, all.size(), sort);
            assertEquals(all, paged, sort);
            assertEquals("Sorted Place 00", all.get(0), sort);
        }
    }

    @Test
    void aCityOrALocationIsRequiredAndDatesAreBounded() throws Exception {
        UUID city = newCity(IST);
        assertEquals(400, get("/v1/hangouts", null).status());
        assertEquals("city", get("/v1/hangouts", null).json().at("/error/fields").fieldNames().next());
        assertEquals(400, get("/v1/hangouts?city=nowhere", null).status());
        assertEquals(400, get("/v1/hangouts?city=" + citySlug(city) + "&sort=best", null).status());
        LocalDate today = today(IST);
        assertEquals(200, list(city, "date=" + today.plusDays(60), null).status());
        assertEquals(400, list(city, "date=" + today.plusDays(61), null).status());
        assertEquals(400, list(city, "date=" + today.minusDays(1), null).status());
        assertEquals(400, list(city, "date=soon", null).status());
    }

    @Test
    void hiddenAndPendingPlacesNeverAppearAndCitiesAreIsolated() throws Exception {
        UUID city = newCity(IST);
        UUID other = newCity(IST);
        newVenue(city, "Visible Place", "cafe", 0.5);
        UUID hidden = newVenue(city, "Hidden Place", "cafe", 0.9);
        UUID pending = newVenue(city, "Pending Place", "cafe", 0.9);
        newVenue(other, "Other City Place", "cafe", 0.9);
        db.update("UPDATE irl.venues SET status = 'hidden' WHERE id = :v", Db.p("v", hidden));
        db.update("UPDATE irl.venues SET status = 'pending_review' WHERE id = :v", Db.p("v", pending));
        visit(newUser("goer"), hidden, today(IST), "public");
        assertEquals(List.of("Visible Place"), names(list(city, "", null)));
        assertEquals(List.of(), names(list(city, "sort=going", null)));
        assertEquals(List.of("Other City Place"), names(list(other, "", null)));
    }

    @Test
    void aCardCarriesEverythingTheClientsNeed() throws Exception {
        UUID city = newCity(IST);
        UUID venue = newVenue(city, "Card Place", "brewery", 0.5, 12.98, 77.6);
        db.update("UPDATE irl.venues SET locality = 'Indiranagar', address = '1 Test Road', category_ids = '{nightlife}' WHERE id = :v", Db.p("v", venue));
        LocalDate today = today(IST);
        visit(newUser("a"), venue, today.plusDays(3), "public");
        visit(newUser("b"), venue, today.plusDays(8), "public");
        JsonNode card = list(city, "", null).json().get("items").get(0);
        assertEquals(venue.toString(), card.get("id").asText());
        assertEquals("Card Place", card.get("name").asText());
        assertEquals("brewery", card.get("venueType").asText());
        assertEquals("© OpenStreetMap contributors", card.get("attribution").asText());
        assertEquals(citySlug(city), card.get("citySlug").asText());
        assertEquals("Indiranagar", card.get("locality").asText());
        assertEquals("1 Test Road", card.get("address").asText());
        assertEquals("venue", card.get("kind").asText());
        assertEquals("confirmed", card.get("confidence").asText());
        assertEquals("nightlife", card.get("categoryIds").get(0).asText());
        assertEquals(12.98, card.get("location").get("lat").asDouble(), 1e-6);
        assertTrue(card.get("cover").isNull());
        assertEquals(0, card.get("upcomingCount").asInt());
        assertEquals(1, card.get("goingThisWeek").asInt(), "the person going in 3 days counts, the one in 8 days does not");
        assertEquals(today.toString(), card.get("going").get("date").asText());
        assertEquals(0, card.get("going").get("count").asInt());
        assertTrue(card.has("slug"));
    }

    @Test
    void searchingAroundAPointWithoutACityStaysWithinTheRadius() throws Exception {
        UUID city = newCity(IST);
        newVenue(city, "Arctic Cafe", "cafe", 0.5, 69.6500, 18.9500);
        newVenue(city, "Arctic Far Cafe", "cafe", 0.9, 69.9000, 18.9500);
        Result result = get("/v1/hangouts?lat=69.6492&lng=18.9553&radiusKm=5", null);
        assertEquals(List.of("Arctic Cafe"), names(result));
        assertEquals(List.of("Arctic Cafe"), names(get("/v1/hangouts?lat=69.6492&lng=18.9553", null)), "a location alone searches within the default radius");
        assertEquals("private, no-store", result.header("Cache-Control"));
    }
}
