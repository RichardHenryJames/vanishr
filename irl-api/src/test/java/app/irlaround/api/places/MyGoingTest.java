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

/** GET /v1/me/going: the caller's own plans, soonest first (upcoming) or most recent first (the last 90 days), with who else is going. */
class MyGoingTest extends PlacesIntegrationTest {
    void visit(TestUser user, UUID venue, LocalDate date, String visibility) {
        db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, visibility, time_window, note) VALUES (:v, :u, :d, :vis, 'evening', 'mine') ON CONFLICT DO NOTHING",
                Db.p("v", venue, "u", user.id(), "d", date, "vis", visibility));
    }

    @Test
    void upcomingPlansComeSoonestFirstWithTheVenueCardAndOverlap() throws Exception {
        UUID city = newCity(IST);
        UUID cafe = newVenue(city, "Overlap Cafe", "cafe", 0.6);
        UUID park = newVenue(city, "Overlap Park", "park", 0.5);
        UUID lake = newVenue(city, "Far Lake", "lake", 0.4);
        LocalDate today = today(IST);
        TestUser me = newUser("me");
        TestUser friend = newUser("friend");
        TestUser quiet = newUser("quietfriend");
        TestUser stranger = newUser("stranger");
        TestUser blocked = newUser("blockedfriend");
        for (TestUser f : List.of(friend, quiet, blocked)) friends(me, f);
        block(me, blocked);
        visit(me, lake, today.plusDays(10), "followers");
        visit(me, cafe, today.plusDays(3), "public");
        visit(me, cafe, today.plusDays(1), "followers");
        visit(me, park, today.plusDays(1), "private");
        visit(friend, cafe, today.plusDays(1), "followers");
        visit(quiet, cafe, today.plusDays(1), "private");
        visit(stranger, cafe, today.plusDays(1), "public");
        visit(blocked, cafe, today.plusDays(1), "public");

        Result result = get("/v1/me/going", me);
        assertEquals(200, result.status(), result.body());
        assertEquals("private, no-store", result.header("Cache-Control"));
        JsonNode items = result.json().get("items");
        assertEquals(4, items.size());
        List<String> dates = new ArrayList<>();
        items.forEach(i -> dates.add(i.get("entry").get("date").asText()));
        assertEquals(List.of(today.plusDays(1).toString(), today.plusDays(1).toString(), today.plusDays(3).toString(), today.plusDays(10).toString()), dates, "soonest first");
        assertEquals(Set.of("Overlap Cafe", "Overlap Park"), Set.of(items.get(0).get("venue").get("name").asText(), items.get(1).get("venue").get("name").asText()));
        assertEquals("Overlap Cafe", items.get(2).get("venue").get("name").asText());
        assertEquals("Far Lake", items.get(3).get("venue").get("name").asText());
        JsonNode cafeTomorrow = null;
        for (JsonNode item : items) if (item.get("venue").get("name").asText().equals("Overlap Cafe") && item.get("entry").get("date").asText().equals(today.plusDays(1).toString())) cafeTomorrow = item;
        assertNotNull(cafeTomorrow);
        assertEquals(1, cafeTomorrow.get("overlap").get("count").asInt(), "only the followed, unblocked, non-private person overlaps");
        assertEquals(friend.id().toString(), cafeTomorrow.get("overlap").get("sample").get(0).get("id").asText());
        assertEquals("followers", cafeTomorrow.get("entry").get("visibility").asText());
        assertEquals("evening", cafeTomorrow.get("entry").get("window").asText());
        assertEquals("mine", cafeTomorrow.get("entry").get("note").asText());
        JsonNode venue = cafeTomorrow.get("venue");
        assertEquals("cafe", venue.get("venueType").asText());
        assertEquals("© OpenStreetMap contributors", venue.get("attribution").asText());
        assertEquals(citySlug(city), venue.get("citySlug").asText());
        assertEquals(5, venue.get("goingThisWeek").asInt(), "me, friend, quiet, stranger and blocked: everyone counts, whatever their visibility");
    }

    @Test
    void pagesWithCursorsWithoutRepeatsOrGaps() throws Exception {
        UUID city = newCity(IST);
        TestUser me = newUser("pager");
        LocalDate today = today(IST);
        List<String> expected = new ArrayList<>();
        for (int i = 0; i < 7; i++) {
            UUID venue = newVenue(city, "Pager Place " + i, "cafe", 0.5);
            visit(me, venue, today.plusDays(i / 2), "followers");
        }
        for (int day = 0; day < 4; day++) {
            List<UUID> ids = db.column("SELECT venue_id FROM irl.venue_visits WHERE user_id = :u AND visit_date = :d ORDER BY venue_id", Db.p("u", me.id(), "d", today.plusDays(day)), UUID.class);
            for (UUID id : ids) expected.add(today.plusDays(day) + "|" + id);
        }
        List<String> seen = new ArrayList<>();
        String cursor = null;
        int pages = 0;
        do {
            Result page = get("/v1/me/going?limit=3" + (cursor == null ? "" : "&cursor=" + cursor), me);
            assertEquals(200, page.status(), page.body());
            for (JsonNode item : page.json().get("items")) {
                UUID id = db.value("SELECT id FROM irl.venues WHERE city_id = :c AND name = :n", Db.p("c", city, "n", item.get("venue").get("name").asText()), UUID.class);
                seen.add(item.get("entry").get("date").asText() + "|" + id);
            }
            cursor = page.json().get("nextCursor").isNull() ? null : page.json().get("nextCursor").asText();
            pages++;
        } while (cursor != null && pages < 10);
        assertEquals(3, pages);
        assertEquals(expected, seen);
        assertEquals(400, get("/v1/me/going?cursor=garbage", me).status());
    }

    @Test
    void pastPlansAreTheLastNinetyDaysMostRecentFirst() throws Exception {
        UUID city = newCity(IST);
        TestUser me = newUser("historian");
        LocalDate today = today(IST);
        UUID yesterday = newVenue(city, "Yesterday Place", "cafe", 0.5);
        UUID lastMonth = newVenue(city, "Last Month Place", "cafe", 0.5);
        UUID nearLimit = newVenue(city, "Ninety Place", "cafe", 0.5);
        UUID tooOld = newVenue(city, "Old Place", "cafe", 0.5);
        UUID now = newVenue(city, "Today Place", "cafe", 0.5);
        visit(me, tooOld, today.minusDays(95), "followers");
        visit(me, nearLimit, today.minusDays(89), "followers");
        visit(me, lastMonth, today.minusDays(30), "followers");
        visit(me, yesterday, today.minusDays(1), "followers");
        visit(me, now, today, "followers");

        JsonNode past = get("/v1/me/going?when=past", me).json().get("items");
        List<String> names = new ArrayList<>();
        past.forEach(i -> names.add(i.get("venue").get("name").asText()));
        assertEquals(List.of("Yesterday Place", "Last Month Place", "Ninety Place"), names);
        JsonNode upcoming = get("/v1/me/going?when=upcoming", me).json().get("items");
        assertEquals(1, upcoming.size());
        assertEquals("Today Place", upcoming.get(0).get("venue").get("name").asText(), "today is still upcoming");
        assertEquals(200, get("/v1/me/going", me).status(), "upcoming is the default");

        Set<String> paged = new HashSet<>();
        String cursor = null;
        do {
            JsonNode page = get("/v1/me/going?when=past&limit=2" + (cursor == null ? "" : "&cursor=" + cursor), me).json();
            page.get("items").forEach(i -> paged.add(i.get("venue").get("name").asText()));
            cursor = page.get("nextCursor").isNull() ? null : page.get("nextCursor").asText();
        } while (cursor != null);
        assertEquals(Set.of("Yesterday Place", "Last Month Place", "Ninety Place"), paged);
        assertEquals(400, get("/v1/me/going?when=future", me).status());
    }

    @Test
    void plansAtHiddenPlacesAreNotListedAndOthersCannotSeeMyPlans() throws Exception {
        UUID city = newCity(IST);
        TestUser me = newUser("owner");
        TestUser other = newUser("other");
        UUID shown = newVenue(city, "Shown Place", "cafe", 0.5);
        UUID hidden = newVenue(city, "Hidden Place", "cafe", 0.5);
        visit(me, shown, today(IST).plusDays(1), "public");
        visit(me, hidden, today(IST).plusDays(1), "public");
        db.update("UPDATE irl.venues SET status = 'hidden' WHERE id = :v", Db.p("v", hidden));
        JsonNode items = get("/v1/me/going", me).json().get("items");
        assertEquals(1, items.size());
        assertEquals("Shown Place", items.get(0).get("venue").get("name").asText());
        assertEquals(0, get("/v1/me/going", other).json().get("items").size(), "a person only ever sees their own list");
        assertFalse(get("/v1/me/going", other).body().contains("Shown Place"));
        assertTrue(get("/v1/me/going", me).body().contains("Shown Place"));
    }
}
