package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Sitemaps and page metadata: only public, real content is listed; pages for anything less are noindex or 404. */
class SeoApiTest extends DiscoveryTestSupport {
    @Autowired IrlProperties properties;

    private List<String> sitemap(String type) throws Exception {
        List<String> paths = new ArrayList<>();
        for (int page = 1; ; page++) {
            var response = get("/v1/seo/sitemap?type=" + type + "&page=" + page, null);
            assertEquals(200, response.status(), response.body());
            paths.addAll(texts(response.json().get("urls"), "path"));
            if (!response.json().get("hasMore").asBoolean()) return paths;
        }
    }

    private JsonNode page(String kind, City city, UUID id) throws Exception {
        var response = get("/v1/seo/" + kind + "/" + city.slug() + "/" + slugOf(kind + "s", id), null);
        assertEquals(200, response.status(), response.body());
        return response.json();
    }

    private String slugOf(String table, UUID id) {
        return db.one("SELECT slug FROM irl." + table + " WHERE id = :id", Db.p("id", id), (rs, i) -> rs.getString(1)).orElseThrow();
    }

    private String eventPath(City city, UUID id) {
        return "/" + city.slug() + "/events/" + slugOf("events", id);
    }

    private String venuePath(City city, UUID id) {
        return "/" + city.slug() + "/venues/" + slugOf("venues", id);
    }

    private UUID community(City city, String visibility, String status, String confidence) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.communities (id, city_id, slug, name, visibility, status, confidence) VALUES (:id, :c, :slug, 'Sitemap club', :v, :s, :conf)",
                Db.p("id", id, "c", city.id(), "slug", "c-" + Text.random("abcdefghjkmnpqrstuvwxyz", 10), "v", visibility, "s", status, "conf", confidence));
        return id;
    }

    @Test
    void sitemapsListOnlyPublicRealContent() throws Exception {
        City city = newCity("seo");
        City hidden = newCity("seoh");
        UUID live = event(city).save();
        UUID unlisted = event(city).visibility("unlisted").save();
        UUID pending = event(city).status("pending_review").save();
        UUID cancelled = event(city).status("cancelled").save();
        UUID sample = event(city).confidence("demo").save();
        UUID idea = event(city).suggestion().save();
        UUID elsewhere = event(hidden).save();

        UUID popular = venue(city, "Popular Park", city.lat(), city.lng(), "park", 0.8);
        UUID thin = venue(city, "Quiet Corner", city.lat(), city.lng(), "cafe", 0.1);
        UUID hosting = venue(city, "Hosting Hall", city.lat(), city.lng(), "theatre", 0.1);
        event(city).venue(hosting).save();
        UUID visited = venue(city, "Visited Lake", city.lat(), city.lng(), "lake", 0.1);
        TestUser user = newUser("seo");
        db.update("INSERT INTO irl.venue_visits (venue_id, user_id, visit_date, visibility) VALUES (:v, :u, current_date + 2, 'public')", Db.p("v", visited, "u", user.id()));
        UUID demoVenue = venue(city, "Sample Studio", city.lat(), city.lng(), "cafe", 0.9, "active", "demo");
        UUID closed = venue(city, "Closed Bar", city.lat(), city.lng(), "bar", 0.9, "hidden", "user");

        UUID club = community(city, "public", "active", "confirmed");
        UUID secretClub = community(city, "private", "active", "confirmed");
        UUID sampleClub = community(city, "public", "active", "demo");
        db.update("UPDATE irl.cities SET status = 'hidden' WHERE id = :id", Db.p("id", hidden.id()));

        List<String> events = sitemap("events");
        assertTrue(events.contains(eventPath(city, live)));
        for (UUID id : List.of(unlisted, pending, cancelled, sample, idea)) assertFalse(events.contains(eventPath(city, id)), slugOf("events", id));
        assertFalse(events.contains(eventPath(hidden, elsewhere)));

        List<String> venues = sitemap("venues");
        for (UUID id : List.of(popular, hosting, visited)) assertTrue(venues.contains(venuePath(city, id)), slugOf("venues", id));
        for (UUID id : List.of(thin, demoVenue, closed)) assertFalse(venues.contains(venuePath(city, id)), slugOf("venues", id));

        List<String> communities = sitemap("communities");
        assertTrue(communities.contains("/" + city.slug() + "/communities/" + slugOf("communities", club)));
        for (UUID id : List.of(secretClub, sampleClub)) assertFalse(communities.contains("/" + city.slug() + "/communities/" + slugOf("communities", id)));

        List<String> cities = sitemap("cities");
        assertTrue(cities.containsAll(List.of("/blr", "/bom", "/" + city.slug())), cities.toString());
        assertFalse(cities.contains("/" + hidden.slug()));
        assertNotNull(get("/v1/seo/sitemap?type=events", null).json().get("urls").get(0).get("lastModified").asText());
    }

    @Test
    void sitemapPagesHoldFiveThousandUrlsAndAreCacheable() throws Exception {
        City city = newCity("seobig");
        db.update("INSERT INTO irl.events (city_id, slug, title, primary_category_id, location, starts_at, status, published_at) "
                        + "SELECT :c, 'bulk-' || g, 'Bulk event ' || g, 'music-concerts', ST_SetSRID(ST_MakePoint(77.59, 12.97), 4326)::geography, now() + interval '3 days', 'published', now() "
                        + "FROM generate_series(1, 5001) g", Db.p("c", city.id()));
        try {
            JsonNode first = get("/v1/seo/sitemap?type=events", null).json();
            assertEquals(5000, first.get("urls").size());
            assertTrue(first.get("hasMore").asBoolean());
            assertEquals(5001, sitemap("events").stream().filter(p -> p.startsWith("/" + city.slug() + "/")).distinct().count());

            var response = get("/v1/seo/sitemap?type=cities", null);
            assertTrue(response.header("Cache-Control").startsWith("public, max-age=300"), response.header("Cache-Control"));
            var again = call(MockMvcRequestBuilders.get("/v1/seo/sitemap?type=cities").header("If-None-Match", response.header("ETag")), null, null);
            assertEquals(304, again.status());
        } finally {
            db.update("DELETE FROM irl.events WHERE city_id = :c", Db.p("c", city.id()));
        }
        for (String bad : List.of("", "type=users", "type=events&page=0", "type=events&page=10001")) {
            assertEquals(400, get("/v1/seo/sitemap?" + bad, null).status(), bad);
        }
        assertEquals(0, get("/v1/seo/sitemap?type=cities&page=2", null).json().get("urls").size());
    }

    @Test
    void eventPageHasCanonicalUrlAndStructuredData() throws Exception {
        City city = newCity("seoe");
        TestUser owner = newUser("seoo");
        UUID org = organizer(owner, "Seo Organisers", true);
        UUID hall = venue(city, "Seo Hall", city.lat(), city.lng(), "theatre", 0.5);
        Instant start = Instant.parse("2031-03-05T13:30:00Z");
        UUID id = event(city).title("Metadata Night").venue(hall).organizer(org).at(start).ends(start.plusSeconds(7200)).price("499.00", "1499")
                .description("A long   description\nfor search engines. ".repeat(20)).save();

        JsonNode meta = page("event", city, id);
        assertEquals("Metadata Night", meta.get("title").asText());
        assertEquals(properties.baseUrl() + eventPath(city, id), meta.get("canonicalUrl").asText());
        assertTrue(meta.get("description").asText().length() <= 160 && meta.get("description").asText().endsWith("…"), meta.toString());
        assertFalse(meta.get("noIndex").asBoolean());
        JsonNode ld = meta.get("jsonLd");
        assertEquals("Event", ld.get("@type").asText());
        assertEquals("2031-03-05T19:00+05:30", ld.get("startDate").asText());
        assertEquals("2031-03-05T21:00+05:30", ld.get("endDate").asText());
        assertEquals("https://schema.org/EventScheduled", ld.get("eventStatus").asText());
        assertEquals("Seo Hall", ld.get("location").get("name").asText());
        assertEquals(city.lat(), ld.get("location").get("geo").get("latitude").asDouble(), 0.001);
        assertEquals("499", ld.get("offers").get("price").asText());
        assertEquals("INR", ld.get("offers").get("priceCurrency").asText());
        assertEquals("Seo Organisers", ld.get("organizer").get("name").asText());
        assertEquals(properties.baseUrl() + "/o/" + db.value("SELECT slug FROM irl.organizers WHERE id = :o", Db.p("o", org), String.class),
                ld.get("organizer").get("url").asText(), "the organiser's public web page");

        UUID free = event(city).title("Free Walk").free().status("cancelled").save();
        JsonNode cancelled = page("event", city, free).get("jsonLd");
        assertEquals("https://schema.org/EventCancelled", cancelled.get("eventStatus").asText());
        assertEquals("0", cancelled.get("offers").get("price").asText());
        assertFalse(page("event", city, event(city).title("Unpriced").save()).get("jsonLd").has("offers"), "an unknown price is not invented");

        for (UUID less : List.of(event(city).visibility("unlisted").save(), event(city).confidence("demo").save(), event(city).suggestion().save())) {
            assertTrue(page("event", city, less).get("noIndex").asBoolean());
        }
        for (String status : List.of("draft", "pending_review", "rejected", "removed")) {
            assertEquals(404, get("/v1/seo/event/" + eventPathParts(city, event(city).status(status).save()), null).status(), status);
        }
        assertEquals(404, get("/v1/seo/event/blr/" + slugOf("events", id), null).status(), "the city is part of the address");
    }

    private String eventPathParts(City city, UUID id) {
        return city.slug() + "/" + slugOf("events", id);
    }

    @Test
    void venuePageDescribesThePlaceAndKeepsThinOrSamplePagesOutOfSearch() throws Exception {
        City city = newCity("seov");
        UUID popular = venue(city, "Big Garden", city.lat(), city.lng(), "garden", 0.9);
        JsonNode meta = page("venue", city, popular);
        assertEquals("Big Garden", meta.get("title").asText());
        assertEquals("Big Garden in Testville", meta.get("description").asText());
        assertEquals(properties.baseUrl() + venuePath(city, popular), meta.get("canonicalUrl").asText());
        assertEquals("Place", meta.get("jsonLd").get("@type").asText());
        assertEquals("Testville", meta.get("jsonLd").get("address").asText());
        assertEquals(city.lng(), meta.get("jsonLd").get("geo").get("longitude").asDouble(), 0.001);
        assertFalse(meta.get("noIndex").asBoolean());

        assertTrue(page("venue", city, venue(city, "Tiny Stall", city.lat(), city.lng(), "cafe", 0.1)).get("noIndex").asBoolean());
        assertTrue(page("venue", city, venue(city, "Demo Deck", city.lat(), city.lng(), "cafe", 0.9, "active", "demo")).get("noIndex").asBoolean());
        UUID closed = venue(city, "Gone Pub", city.lat(), city.lng(), "pub", 0.9, "hidden", "user");
        assertEquals(404, get("/v1/seo/venue/" + city.slug() + "/" + slugOf("venues", closed), null).status());
        assertEquals(404, get("/v1/seo/venue/" + city.slug() + "/no-such-place", null).status());
    }
}
