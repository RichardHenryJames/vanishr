package app.irlaround.api.places;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Rules of the going API: date bounds in the city time zone, limits, validation, upsert and delete, rate limit and caching. */
class GoingRulesTest extends PlacesIntegrationTest {
    @Test
    void upsertChangesTheEntryInsteadOfAddingAnother() throws Exception {
        UUID venue = newVenue(newCity(IST), "Upsert Cafe", "cafe", 0.5);
        LocalDate date = today(IST).plusDays(4);
        TestUser me = newUser("upsert");
        assertEquals(200, put("/v1/venues/" + venue + "/going", me, Map.of("date", date.toString(), "window", "morning", "visibility", "followers", "note", "first")).status());
        Result second = put("/v1/venues/" + venue + "/going", me, Map.of("date", date.toString(), "window", "late_night", "visibility", "public", "note", "second"));
        assertEquals(200, second.status());
        JsonNode day = day(second.json(), date);
        assertEquals(1, day.get("count").asInt());
        assertEquals("late_night", day.get("mine").get("window").asText());
        assertEquals("public", day.get("mine").get("visibility").asText());
        assertEquals("second", day.get("mine").get("note").asText());
        assertEquals(1, db.count("SELECT count(*) FROM irl.venue_visits WHERE user_id = :u", Db.p("u", me.id())));
        assertEquals("Asia/Kolkata", second.json().get("timezone").asText());
        assertEquals(venue.toString(), second.json().get("venueId").asText());
    }

    @Test
    void theDefaultVisibilityComesFromTheProfileSetting() throws Exception {
        UUID venue = newVenue(newCity(IST), "Default Cafe", "cafe", 0.5);
        LocalDate date = today(IST).plusDays(1);
        TestUser unset = newUser("unset");
        TestUser openPerson = newUser("open");
        TestUser closedPerson = newUser("closed");
        profile(openPerson, "public", "public");
        profile(closedPerson, "public", "private");
        for (TestUser u : List.of(unset, openPerson, closedPerson)) assertEquals(200, put("/v1/venues/" + venue + "/going", u, Map.of("date", date.toString())).status());
        assertEquals("followers", entryVisibility(unset, venue, date), "followers when nothing is set");
        assertEquals("public", entryVisibility(openPerson, venue, date));
        assertEquals("private", entryVisibility(closedPerson, venue, date));
        assertEquals(200, put("/v1/venues/" + venue + "/going", closedPerson, Map.of("date", date.toString(), "visibility", "public")).status());
        assertEquals("public", entryVisibility(closedPerson, venue, date), "an explicit choice wins");
    }

    String entryVisibility(TestUser user, UUID venue, LocalDate date) {
        return db.value("SELECT visibility FROM irl.venue_visits WHERE user_id = :u AND venue_id = :v AND visit_date = :d", Db.p("u", user.id(), "v", venue, "d", date), String.class);
    }

    @Test
    void deleteClearsTheEntryAndIsIdempotent() throws Exception {
        UUID venue = newVenue(newCity(IST), "Delete Cafe", "cafe", 0.5);
        LocalDate date = today(IST).plusDays(2);
        TestUser me = newUser("deleter");
        TestUser other = newUser("other");
        assertEquals(200, going(me, venue, date, "public").status());
        assertEquals(200, going(other, venue, date, "public").status());
        Result cleared = delete("/v1/venues/" + venue + "/going?date=" + date, me);
        assertEquals(200, cleared.status(), cleared.body());
        JsonNode day = day(cleared.json(), date);
        assertEquals(1, day.get("count").asInt());
        assertTrue(day.get("mine").isNull());
        assertEquals(200, delete("/v1/venues/" + venue + "/going?date=" + date, me).status(), "clearing twice is fine");
        assertEquals(1, db.count("SELECT count(*) FROM irl.venue_visits WHERE venue_id = :v", Db.p("v", venue)));
        assertEquals(400, delete("/v1/venues/" + venue + "/going", me).status(), "the date is required");
        assertEquals(400, delete("/v1/venues/" + venue + "/going?date=tomorrow", me).status());
        assertEquals(401, delete("/v1/venues/" + venue + "/going?date=" + date, null).status());
    }

    @Test
    void datesRunFromTodayToSixtyDaysAhead() throws Exception {
        UUID venue = newVenue(newCity(IST), "Bounds Cafe", "cafe", 0.5);
        TestUser me = newUser("bounds");
        LocalDate today = today(IST);
        assertEquals(200, going(me, venue, today, "followers").status());
        assertEquals(200, going(me, venue, today.plusDays(60), "followers").status());
        for (LocalDate bad : List.of(today.minusDays(1), today.plusDays(61), today.plusYears(3))) {
            Result result = going(me, venue, bad, "followers");
            assertEquals(400, result.status(), bad.toString());
            assertEquals("validation_failed", result.json().at("/error/code").asText());
            assertNotNull(result.json().at("/error/fields/date").asText(null), bad.toString());
        }
    }

    @Test
    void todayIsEvaluatedInTheCityTimeZoneAroundMidnightIst() throws Exception {
        UUID venue = newVenue(newCity(IST), "Midnight Cafe", "cafe", 0.5);
        LocalDate dec28 = LocalDate.of(2026, 12, 28);
        // 23:55 IST on 28 December is still 28 December in the city (and 18:25 UTC)
        clock.set(Instant.parse("2026-12-28T18:25:00Z"));
        TestUser me = fresh(newUser("midnight"));
        assertEquals(200, going(me, venue, dec28, "followers").status());
        assertEquals(200, going(me, venue, dec28.plusDays(60), "followers").status());
        assertEquals(400, going(me, venue, dec28.plusDays(61), "followers").status());
        // 00:05 IST on 29 December: it is already tomorrow in the city, although UTC still says 28 December
        clock.set(Instant.parse("2026-12-28T18:35:00Z"));
        me = fresh(me);
        assertEquals(400, going(me, venue, dec28, "followers").status(), "28 December is yesterday in Kolkata");
        assertEquals(200, going(me, venue, dec28.plusDays(1), "followers").status());
        assertEquals(200, going(me, venue, dec28.plusDays(61), "followers").status(), "the window moved with the city's midnight");
        JsonNode view = get("/v1/venues/" + venue + "/going", me).json();
        assertEquals("2026-12-29", view.get("days").get(0).get("date").asText(), "the default window starts on the city's today");
        assertEquals(14, view.get("days").size());
    }

    @Test
    void anotherTimeZoneUsesItsOwnToday() throws Exception {
        UUID venue = newVenue(newCity("America/Los_Angeles"), "Pacific Cafe", "cafe", 0.5);
        // 03:00 UTC on 29 December is 19:00 on 28 December in Los Angeles
        clock.set(Instant.parse("2026-12-29T03:00:00Z"));
        TestUser me = fresh(newUser("pacific"));
        assertEquals(200, going(me, venue, LocalDate.of(2026, 12, 28), "followers").status());
        assertEquals(400, going(me, venue, LocalDate.of(2026, 12, 27), "followers").status());
        assertEquals("America/Los_Angeles", get("/v1/venues/" + venue + "/going", me).json().get("timezone").asText());
    }

    @Test
    void atMostTenPlacesPerDay() throws Exception {
        UUID city = newCity(IST);
        LocalDate date = today(IST).plusDays(5);
        TestUser me = newUser("busy");
        List<UUID> venues = new ArrayList<>();
        for (int i = 0; i < 11; i++) venues.add(newVenue(city, "Busy Place " + i, "cafe", 0.5));
        for (int i = 0; i < 10; i++) assertEquals(200, going(me, venues.get(i), date, "followers").status(), "entry " + i);
        Result eleventh = going(me, venues.get(10), date, "followers");
        assertEquals(409, eleventh.status());
        assertEquals("conflict", eleventh.json().at("/error/code").asText());
        assertEquals(200, going(me, venues.get(3), date, "public").status(), "changing an existing entry is not a new one");
        assertEquals(200, going(me, venues.get(10), date.plusDays(1), "followers").status(), "another day has its own ten");
    }

    @Test
    void atMostThirtyFutureDaysWithPlans() throws Exception {
        UUID city = newCity(IST);
        UUID venue = newVenue(city, "Planner Cafe One", "cafe", 0.5);
        UUID other = newVenue(city, "Planner Cafe Two", "cafe", 0.5);
        TestUser me = newUser("planner");
        LocalDate today = today(IST);
        for (int i = 0; i < 30; i++) assertEquals(200, going(me, venue, today.plusDays(i), "followers").status(), "day " + i);
        Result thirtyFirst = going(me, venue, today.plusDays(30), "followers");
        assertEquals(409, thirtyFirst.status());
        assertEquals(200, going(me, other, today.plusDays(7), "followers").status(), "a second place on a day that already has plans is fine");
        assertEquals(200, going(me, venue, today.plusDays(7), "public").status());
        db.update("DELETE FROM irl.venue_visits WHERE user_id = :u AND visit_date = :d", Db.p("u", me.id(), "d", today.plusDays(1)));
        assertEquals(200, going(me, venue, today.plusDays(30), "followers").status(), "freeing a day frees the slot");
    }

    @Test
    void pastDaysDoNotCountAgainstTheFutureLimit() throws Exception {
        UUID city = newCity(IST);
        UUID venue = newVenue(city, "History Cafe", "cafe", 0.5);
        TestUser me = newUser("history");
        LocalDate today = today(IST);
        for (int i = 1; i <= 40; i++) db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date) VALUES (:v, :u, :d)", Db.p("v", venue, "u", me.id(), "d", today.minusDays(i)));
        assertEquals(200, going(me, venue, today.plusDays(1), "followers").status());
    }

    @Test
    void sixtyWritesAnHourThenRateLimited() throws Exception {
        UUID venue = newVenue(newCity(IST), "Rate Cafe", "cafe", 0.5);
        TestUser me = newUser("rated");
        LocalDate date = today(IST).plusDays(1);
        for (int i = 0; i < 60; i++) assertEquals(200, going(me, venue, date, i % 2 == 0 ? "followers" : "public").status(), "write " + i);
        Result limited = going(me, venue, date, "followers");
        assertEquals(429, limited.status());
        assertEquals("rate_limited", limited.json().at("/error/code").asText());
        assertNotNull(limited.header("Retry-After"));
        assertEquals(429, delete("/v1/venues/" + venue + "/going?date=" + date, me).status(), "deletes count as writes");
        assertEquals(200, get("/v1/venues/" + venue + "/going", me).status(), "reads are not limited by it");
        assertEquals(200, going(newUser("another"), venue, date, "followers").status(), "the limit is per person");
    }

    @Test
    void validationErrorsNameTheFields() throws Exception {
        UUID venue = newVenue(newCity(IST), "Valid Cafe", "cafe", 0.5);
        TestUser me = newUser("validator");
        String date = today(IST).plusDays(1).toString();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("date", "31-12-2026");
        body.put("window", "midnight");
        body.put("visibility", "friends");
        body.put("note", "x".repeat(141));
        Result result = put("/v1/venues/" + venue + "/going", me, body);
        assertEquals(400, result.status());
        JsonNode fields = result.json().at("/error/fields");
        for (String field : List.of("date", "window", "visibility", "note")) assertTrue(fields.has(field), field + " in " + result.body());
        assertEquals(400, put("/v1/venues/" + venue + "/going", me, Map.of("window", "evening")).status(), "date is required");
        assertEquals(400, put("/v1/venues/" + venue + "/going", me, Map.of("date", date, "surprise", "x")).status(), "unknown fields are refused");
        assertEquals(400, put("/v1/venues/" + venue + "/going", me, "not json").status());
        assertEquals(200, put("/v1/venues/" + venue + "/going", me, Map.of("date", date, "note", "  x\u0007y  ")).status());
        assertEquals("xy", db.value("SELECT note FROM irl.venue_visits WHERE user_id = :u", Db.p("u", me.id()), String.class), "control characters are stripped");
    }

    @Test
    void aPlaceThatDoesNotExistOrIsHiddenIsNotFound() throws Exception {
        UUID city = newCity(IST);
        UUID hidden = newVenue(city, "Hidden Cafe", "cafe", 0.5);
        db.update("UPDATE irl.venues SET status = 'hidden' WHERE id = :v", Db.p("v", hidden));
        UUID pending = newVenue(city, "Pending Cafe", "cafe", 0.5);
        db.update("UPDATE irl.venues SET status = 'pending_review' WHERE id = :v", Db.p("v", pending));
        TestUser me = newUser("seeker");
        String date = today(IST).plusDays(1).toString();
        for (String id : List.of(hidden.toString(), pending.toString(), UUID.randomUUID().toString(), "not-a-uuid")) {
            assertEquals(404, put("/v1/venues/" + id + "/going", me, Map.of("date", date)).status(), id);
            assertEquals(404, get("/v1/venues/" + id + "/going", null).status(), id);
            assertEquals(404, delete("/v1/venues/" + id + "/going?date=" + date, me).status(), id);
        }
    }

    @Test
    void writingRequiresASignedInUser() throws Exception {
        UUID venue = newVenue(newCity(IST), "Anon Cafe", "cafe", 0.5);
        Result result = put("/v1/venues/" + venue + "/going", null, Map.of("date", today(IST).toString()));
        assertEquals(401, result.status());
        assertEquals("unauthorized", result.json().at("/error/code").asText());
        assertEquals(401, get("/v1/me/going", null).status());
    }

    @Test
    void theViewWindowDefaultsToFourteenDaysAndIsClamped() throws Exception {
        UUID venue = newVenue(newCity(IST), "Window Cafe", "cafe", 0.5);
        LocalDate today = today(IST);
        JsonNode normal = get("/v1/venues/" + venue + "/going", null).json();
        assertEquals(14, normal.get("days").size());
        assertEquals(today.toString(), normal.get("days").get(0).get("date").asText());
        assertEquals(30, get("/v1/venues/" + venue + "/going?days=500", null).json().get("days").size());
        assertEquals(1, get("/v1/venues/" + venue + "/going?days=0", null).json().get("days").size());
        assertEquals(today.toString(), get("/v1/venues/" + venue + "/going?from=" + today.minusDays(10), null).json().get("days").get(0).get("date").asText(), "the past is not browsable");
        JsonNode later = get("/v1/venues/" + venue + "/going?from=" + today.plusDays(20) + "&days=3", null).json();
        assertEquals(today.plusDays(20).toString(), later.get("days").get(0).get("date").asText());
        assertEquals(3, later.get("days").size());
        assertEquals(400, get("/v1/venues/" + venue + "/going?from=" + today.plusDays(61), null).status());
        assertEquals(400, get("/v1/venues/" + venue + "/going?from=nonsense", null).status());
        assertEquals(400, get("/v1/venues/" + venue + "/going?days=abc", null).status());
        for (JsonNode day : normal.get("days")) {
            assertEquals(0, day.get("count").asInt());
            assertEquals(0, day.get("friends").size());
            assertTrue(day.get("mine").isNull());
        }
    }

    @Test
    void anonymousReadsMayBeCachedBriefly() throws Exception {
        UUID venue = newVenue(newCity(IST), "Cache Cafe", "cafe", 0.5);
        Result anonymous = get("/v1/venues/" + venue + "/going", null);
        assertEquals("public, max-age=30, stale-while-revalidate=120", anonymous.header("Cache-Control"));
        assertTrue(anonymous.raw().getHeaders("Vary").contains("Authorization, Accept-Language"), anonymous.raw().getHeaders("Vary").toString());
        Result signedIn = get("/v1/venues/" + venue + "/going", newUser("cached"));
        assertEquals("private, no-store", signedIn.header("Cache-Control"));
        Result write = going(newUser("writer"), venue, today(IST), "followers");
        assertEquals("private, no-store", write.header("Cache-Control"));
        assertEquals("nosniff", anonymous.header("X-Content-Type-Options"), "the same security headers as the main chain");
    }

    @Test
    void corsPreflightForThePublicRouteStillWorks() throws Exception {
        UUID venue = newVenue(newCity(IST), "Cors Cafe", "cafe", 0.5);
        var response = mvc.perform(MockMvcRequestBuilders.options("/v1/venues/" + venue + "/going").header("Origin", "http://localhost:3000")
                .header("Access-Control-Request-Method", "GET")).andReturn().getResponse();
        assertEquals("http://localhost:3000", response.getHeader("Access-Control-Allow-Origin"));
        var cors = mvc.perform(MockMvcRequestBuilders.get("/v1/hangouts?city=blr").header("Origin", "http://localhost:3000")).andReturn().getResponse();
        assertEquals("http://localhost:3000", cors.getHeader("Access-Control-Allow-Origin"));
    }
}
