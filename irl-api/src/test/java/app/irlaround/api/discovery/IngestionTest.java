package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import javax.imageio.ImageIO;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.ingest.CuratedSuggestionLoader;
import app.irlaround.api.ingest.EventIngestionService;
import app.irlaround.api.ingest.EventIngestionService.Item;
import app.irlaround.api.ingest.EventIngestionService.Outcome;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** The one door for events from sources (upsert, duplicates, expiry) and the curated suggestions loader. */
class IngestionTest extends DiscoveryTestSupport {
    @Autowired EventIngestionService ingestion;
    @Autowired CuratedSuggestionLoader loader;

    private UUID source(String kind, String permission, boolean enabled) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.event_sources (id, kind, name, permission_status, enabled) VALUES (:id, :k, :n, :p, :e)",
                Db.p("id", id, "k", kind, "n", "test " + id, "p", permission, "e", enabled));
        return id;
    }

    /** A valid dated item; tests change one thing at a time. */
    private static final class Draft {
        String external = "x-" + Text.random("abcdefghjkmnpqrstuvwxyz", 8);
        String title = "Feed concert " + Text.random("abcdefghjkmnpqrstuvwxyz", 8);
        String category = "music-concerts";
        UUID city;
        UUID venue;
        Double lat, lng;
        Instant starts = Instant.now().plus(Duration.ofDays(5)).truncatedTo(ChronoUnit.SECONDS);
        Instant ends;
        BigDecimal min, max;
        Boolean free;
        String currency, booking, sourceUrl;
        boolean suggestion;

        Draft(City c) {
            city = c.id();
            lat = c.lat();
            lng = c.lng();
        }

        Item item() {
            return new Item(external, city, title, "From a feed.", category, venue, lat, lng, "Feed Hall", "1 Feed Road", starts, ends, min, max, currency, free, booking, sourceUrl, null, suggestion);
        }
    }

    private String column(UUID event, String column) {
        return db.one("SELECT " + column + "::text FROM irl.events WHERE id = :id", Db.p("id", event), (rs, i) -> rs.getString(1)).orElse(null);
    }

    @Test
    void onlyPermittedEnabledSourcesMaySupplyValidEvents() {
        City city = newCity("ing");
        City other = newCity("ingo", "Asia/Kolkata", 19.0760, 72.8777);
        UUID source = source("partner_api", "permitted", true);
        Draft draft = new Draft(city);

        assertEquals(Outcome.REFUSED, ingestion.upsert(UUID.randomUUID(), draft.item()).outcome());
        assertEquals(Outcome.REFUSED, ingestion.upsert(source("csv", "pending", true), draft.item()).outcome());
        assertEquals(Outcome.REFUSED, ingestion.upsert(source("csv", "unknown", true), draft.item()).outcome());
        assertEquals(Outcome.REFUSED, ingestion.upsert(source("partner_api", "permitted", false), draft.item()).outcome());

        java.util.List<java.util.function.Consumer<Draft>> broken = java.util.List.of(
                d -> d.external = " ", d -> d.title = "ab", d -> d.title = "t".repeat(141), d -> d.city = UUID.randomUUID(), d -> d.category = "no-such",
                d -> d.starts = null, d -> d.ends = d.starts.minusSeconds(60), d -> d.min = new BigDecimal("-1"),
                d -> { d.min = new BigDecimal("500"); d.max = new BigDecimal("100"); }, d -> { d.lat = null; d.lng = null; }, d -> d.lat = 200.0,
                d -> { d.lat = 19.0760; d.lng = 72.8777; }, d -> d.venue = venue(other, "Elsewhere Hall", other.lat(), other.lng(), "theatre", 0.3),
                d -> d.starts = Instant.now().minusSeconds(3600));
        for (int i = 0; i < broken.size(); i++) {
            Draft bad = new Draft(city);
            broken.get(i).accept(bad);
            var result = ingestion.upsert(source, bad.item());
            assertEquals(Outcome.SKIPPED, result.outcome(), "case " + i + " " + result.message());
            assertNotNull(result.message());
        }
        assertEquals(0, intOf("SELECT count(*) FROM irl.events WHERE source_id = :s", "s", source));
    }

    @Test
    void createsWithSourceTrackingAndTheRightModerationState() {
        City city = newCity("ingc");
        UUID source = source("partner_api", "permitted", true);
        Draft draft = new Draft(city);
        draft.min = BigDecimal.ZERO;
        draft.booking = "http://insecure.example/book";
        draft.sourceUrl = "https://feed.example/events/1";
        draft.lat = city.lat() + 0.000000123;
        var created = ingestion.upsert(source, draft.item());
        assertEquals(Outcome.CREATED, created.outcome(), created.message());
        UUID id = created.eventId();
        assertEquals("published", column(id, "status"));
        assertEquals("confirmed", column(id, "confidence"));
        assertEquals("true", column(id, "is_free"), "a price of zero means free");
        assertNull(column(id, "price_min"));
        assertNull(column(id, "booking_url"), "only https links are kept");
        assertEquals("https://feed.example/events/1", column(id, "source_url"));
        assertEquals("INR", column(id, "currency").strip());
        assertNotNull(column(id, "last_verified_at"));
        assertNotNull(column(id, "published_at"));
        assertEquals(draft.external, column(id, "external_id"));

        UUID manual = ingestion.upsert(source("manual", "permitted", true), new Draft(city).item()).eventId();
        assertEquals("pending_review", column(manual, "status"), "other sources wait for a moderator");
        UUID sample = ingestion.upsert(source("demo", "permitted", true), new Draft(city).item()).eventId();
        assertEquals("demo", column(sample, "confidence"));

        Draft idea = new Draft(city);
        idea.suggestion = true;
        idea.starts = null;
        UUID undated = ingestion.upsert(source("editorial", "permitted", true), idea.item()).eventId();
        assertEquals("suggestion", column(undated, "confidence"));
        assertNull(column(undated, "starts_at"));
    }

    @Test
    void theSameExternalIdUpdatesAndNotifiesAttendeesOfRealChanges() {
        City city = newCity("ingu");
        UUID source = source("csv", "permitted", true);
        Draft draft = new Draft(city);
        UUID id = ingestion.upsert(source, draft.item()).eventId();
        TestUser fan = newUser("fan");
        attend(id, fan, "going");
        db.update("INSERT INTO irl.reminder_log (user_id, event_id, kind) VALUES (:u, :e, 'day_before')", Db.p("u", fan.id(), "e", id));

        var same = ingestion.upsert(source, draft.item());
        assertEquals(Outcome.UNCHANGED, same.outcome());
        assertEquals(id, same.eventId());
        assertEquals(0, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u", "u", fan.id()));

        draft.starts = draft.starts.plus(Duration.ofHours(1));
        assertEquals(Outcome.UPDATED, ingestion.upsert(source, draft.item()).outcome());
        assertEquals(1, intOf("SELECT count(*) FROM irl.notifications WHERE user_id = :u AND type = 'event_changed'", "u", fan.id()));
        assertEquals(0, intOf("SELECT count(*) FROM irl.reminder_log WHERE event_id = :e", "e", id), "reminders follow the new time");
        assertEquals(1, intOf("SELECT count(*) FROM irl.events WHERE source_id = :s", "s", source));

        db.update("UPDATE irl.events SET status = 'completed' WHERE id = :id", Db.p("id", id));
        draft.starts = draft.starts.plus(Duration.ofDays(7));
        ingestion.upsert(source, draft.item());
        assertEquals("published", column(id, "status"), "a new future date revives a finished listing");

        db.update("UPDATE irl.events SET status = 'removed' WHERE id = :id", Db.p("id", id));
        draft.title = "Renamed after removal";
        var removed = ingestion.upsert(source, draft.item());
        assertEquals(Outcome.SKIPPED, removed.outcome());
        assertEquals("removed", column(id, "status"));
        assertTrue(!"Renamed after removal".equals(column(id, "title")), "a moderator's removal is final");
    }

    @Test
    void theSameEventFromAnotherSourceIsReportedNotListedTwice() {
        City city = newCity("ingd");
        Draft first = new Draft(city);
        UUID id = ingestion.upsert(source("csv", "permitted", true), first.item()).eventId();
        Draft again = new Draft(city);
        again.title = "  " + first.title.toUpperCase() + "!! ";
        again.starts = first.starts;
        var duplicate = ingestion.upsert(source("public_feed", "permitted", true), again.item());
        assertEquals(Outcome.DUPLICATE, duplicate.outcome(), duplicate.message());
        assertEquals(id, duplicate.eventId());
        assertEquals(1, intOf("SELECT count(*) FROM irl.events WHERE city_id = :c", "c", city.id()));
    }

    @Test
    void expiryRemovesOnlyUpcomingEventsTheSourceStoppedConfirming() {
        City city = newCity("inge");
        UUID source = source("partner_api", "permitted", true);
        UUID stale = ingestion.upsert(source, new Draft(city).item()).eventId();
        UUID fresh = ingestion.upsert(source, new Draft(city).item()).eventId();
        Draft idea = new Draft(city);
        idea.suggestion = true;
        idea.starts = null;
        UUID undated = ingestion.upsert(source, idea.item()).eventId();
        db.update("UPDATE irl.events SET last_verified_at = now() - interval '3 days' WHERE id IN (:ids)", Db.p("ids", java.util.List.of(stale, undated)));

        assertEquals(1, ingestion.expireStale(source, Instant.now().minus(Duration.ofDays(1))));
        assertEquals("removed", column(stale, "status"));
        assertEquals("published", column(fresh, "status"));
        assertEquals("published", column(undated, "status"));

        UUID run = ingestion.startRun(source);
        ingestion.finishRun(run, 3, 2, 1, 1, 0, "n".repeat(900));
        assertEquals(1, intOf("SELECT count(*) FROM irl.event_source_runs WHERE id = :id AND finished_at IS NOT NULL AND created_count = 3 AND updated_count = 2 "
                + "AND length(note) = 500", "id", run));
        assertEquals(1, intOf("SELECT count(*) FROM irl.event_sources WHERE id = :s AND last_synced_at IS NOT NULL", "s", source));
    }

    // ------------------------------------------------------------------ curated suggestions

    private static final String HEADER = "city,title,description,category,venue,address,locality,lat,lng,kind,image_file,attribution,source_note\n";

    private void removeCurated() {
        db.update("DELETE FROM irl.events WHERE source_id IN (SELECT id FROM irl.event_sources WHERE name = 'IRL Around curated suggestions')", Db.p());
        db.update("DELETE FROM irl.venues WHERE source = 'curated'", Db.p());
    }

    private static void jpeg(Path file) throws IOException {
        BufferedImage image = new BufferedImage(800, 600, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(new Color(40, 120, 60));
        g.fillRect(0, 0, 800, 600);
        g.dispose();
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", bytes);
        Files.write(file, bytes.toByteArray());
    }

    private UUID venueNamed(City city, String name) {
        return db.one("SELECT id FROM irl.venues WHERE city_id = :c AND name = :n", Db.p("c", city.id(), "n", name), (rs, i) -> Db.uuid(rs, "id")).orElseThrow();
    }

    private String description(String path, String language) throws Exception {
        var response = call(MockMvcRequestBuilders.get(path).header("Accept-Language", language), null, null);
        assertEquals(200, response.status(), response.body());
        JsonNode node = response.json().get("description");
        return node == null || node.isNull() ? null : node.asText();
    }

    @Test
    void curatedRowsBecomeUndatedSuggestionsWithPhotosAndHindi(@TempDir Path root) throws Exception {
        City city = newCity("cur");
        Path curated = Files.createDirectory(root.resolve("curated"));
        jpeg(Files.createDirectory(root.resolve("photos")).resolve("garden.jpg"));
        String c = city.slug();
        String at = city.lat() + "," + city.lng();
        Files.writeString(curated.resolve("a.csv"), "\uFEFF" + HEADER
                + c + ",Curated Garden,\"A quiet garden, with \"\"old\"\" trees.\nGood for walks.\",free-activities,Curated Garden,Garden Road,Old Town," + at
                + ",outdoor,garden.jpg,Photo: A / CC BY 4.0,Coordinates © OpenStreetMap contributors (ODbL)\n"
                + c + ",Curated Fort,A fort on a hill.,Art & Culture,Curated Fort,Fort Road,Old Town," + at + ",landmark,missing.jpg,,\n"
                + c + ",Bad Category,x,spaceships,Nowhere,,," + at + ",venue,,,\n"
                + c + ",Far Away,x,free-activities,Far Away,,,19.0760,72.8777,venue,,,\n"
                + c + ",Not Numbers,x,free-activities,Not Numbers,,,north,east,venue,,,\n"
                + c + ",,no title,free-activities,Nameless,,," + at + ",venue,,,\n"
                + "nowhere,Lost,x,free-activities,Lost,,," + at + ",venue,,,\n"
                + c + ",Sneaky,x,free-activities,Sneaky,,," + at + ",venue,../photos/../curated/a.hi.csv,,\n");
        Files.writeString(curated.resolve("a.hi.csv"), "city,title,description_hi\n" + c + ",Curated Garden,पुराने पेड़ों वाला शांत बाग़।\n");
        try {
            var result = loader.loadDirectory(curated);
            assertEquals(3, result.venuesCreated(), result.errors().toString());
            assertEquals(3, result.eventsCreated(), result.errors().toString());
            assertEquals(5, result.skipped(), result.errors().toString());
            String errors = String.join("\n", result.errors());
            for (String expected : java.util.List.of("a.csv:4: unknown category", "a.csv:5: the place is outside", "a.csv:6: invalid coordinates", "a.csv:7: missing title",
                    "a.csv:8: unknown city", "missing.jpg: the photo was not found", "a.hi.csv: the photo was not found")) {
                assertTrue(errors.contains(expected), expected + " in\n" + errors);
            }

            UUID garden = venueNamed(city, "Curated Garden");
            assertEquals(1, intOf("SELECT count(*) FROM irl.venues WHERE id = :id AND source = 'curated' AND confidence = 'suggestion' AND venue_type = 'park' AND status = 'active' "
                    + "AND cover_media_id IS NOT NULL", "id", garden));
            assertEquals("Photo: A / CC BY 4.0", db.one("SELECT m.attribution FROM irl.media_assets m JOIN irl.venues v ON v.cover_media_id = m.id WHERE v.id = :id",
                    Db.p("id", garden), (rs, i) -> rs.getString(1)).orElseThrow());
            assertEquals(1, intOf("SELECT count(*) FROM irl.venues WHERE id = :id AND attribution = '© OpenStreetMap contributors'", "id", garden), "place credit, not photo credit");
            assertEquals(1, intOf("SELECT count(*) FROM irl.venues WHERE id = :id AND attribution IS NULL", "id", venueNamed(city, "Curated Fort")));
            UUID event = db.one("SELECT id FROM irl.events WHERE venue_id = :v", Db.p("v", garden), (rs, i) -> Db.uuid(rs, "id")).orElseThrow();
            assertEquals(1, intOf("SELECT count(*) FROM irl.events WHERE id = :id AND confidence = 'suggestion' AND status = 'published' AND starts_at IS NULL AND price_min IS NULL", "id", event));

            String english = "A quiet garden, with \"old\" trees.\nGood for walks.";
            assertEquals(english, description("/v1/venues/" + garden, "en-IN"));
            assertEquals("पुराने पेड़ों वाला शांत बाग़।", description("/v1/venues/" + garden, "hi-IN"));
            assertEquals("पुराने पेड़ों वाला शांत बाग़।", description("/v1/events/" + event, "hi"));
            assertEquals(english, description("/v1/events/" + event, "en"));
            assertEquals("A fort on a hill.", description("/v1/venues/" + venueNamed(city, "Curated Fort"), "hi"), "no translation: the English text");

            var again = loader.loadDirectory(curated);
            assertEquals(0, again.venuesCreated() + again.eventsCreated() + again.updated(), again.errors().toString());
            assertEquals(3, intOf("SELECT count(*) FROM irl.venues WHERE city_id = :c", "c", city.id()));
            assertEquals(3, intOf("SELECT count(*) FROM irl.events WHERE city_id = :c", "c", city.id()));

            // the English text changes without a new translation: the old Hindi is not shown against it
            loader.loadCsv(HEADER + c + ",Curated Garden,Now with a lake.,free-activities,Curated Garden,Garden Road,Old Town," + at + ",outdoor,,,\n", "b.csv", null);
            assertEquals("Now with a lake.", description("/v1/venues/" + garden, "hi"));
            assertEquals("Now with a lake.", description("/v1/events/" + event, "hi"));
        } finally {
            removeCurated();
        }
    }

    @Test
    void anImportedPlaceIsReusedAndOnlyFilledInWhereEmpty() throws Exception {
        City city = newCity("curo");
        UUID park = venue(city, "Heritage Park", city.lat(), city.lng(), "park", 0.9, "active", "osm");
        try {
            var result = loader.loadCsv(HEADER + city.slug() + ",Heritage Park,Shady lawns.,free-activities,heritage park,,," + city.lat() + "," + city.lng() + ",outdoor,,,\n", "c.csv", null);
            assertEquals(0, result.venuesCreated(), result.errors().toString());
            assertEquals(1, result.eventsCreated());
            assertEquals(1, intOf("SELECT count(*) FROM irl.venues WHERE city_id = :c", "c", city.id()));
            assertEquals("Shady lawns.", description("/v1/venues/" + park, "en"));
            assertEquals("osm", db.one("SELECT source FROM irl.venues WHERE id = :id", Db.p("id", park), (rs, i) -> rs.getString(1)).orElseThrow());
        } finally {
            db.update("DELETE FROM irl.events WHERE city_id = :c", Db.p("c", city.id()));
        }
    }

    @Test
    void theShippedCuratedFilesLoadCompletelyInEveryCity() throws java.io.IOException {
        Path curated = Path.of("..", "data", "curated");
        assertTrue(Files.isDirectory(curated), curated.toAbsolutePath().toString());
        long cities;
        try (var files = Files.list(curated)) {
            cities = files.map(f -> f.getFileName().toString()).filter(f -> f.endsWith("-suggestions.csv") && !f.startsWith("all-")).count();
        }
        removeCurated();
        try {
            var result = loader.loadDirectory(curated);
            assertEquals(java.util.List.of(), result.errors());
            assertEquals(0, result.skipped());
            assertTrue(result.eventsCreated() >= 100, String.valueOf(result.eventsCreated()));
            assertEquals(cities, intOf("SELECT count(DISTINCT v.city_id) FROM irl.venues v WHERE v.source = 'curated'"));
            assertEquals(0, intOf("SELECT count(*) FROM irl.events e JOIN irl.venues v ON v.id = e.venue_id WHERE v.source = 'curated' AND e.description_hi IS NULL"));
            assertEquals(0, intOf("SELECT count(*) FROM irl.events e JOIN irl.venues v ON v.id = e.venue_id WHERE v.source = 'curated' AND NOT v.category_ids @> ARRAY[e.primary_category_id]"),
                    "Explore lists a curated place under the category of each of its suggestions");
        } finally {
            removeCurated();
        }
    }

    @Test
    void theOptionalTypeColumnChoosesThePlaceType() throws Exception {
        City city = newCity("curt");
        String at = city.lat() + "," + city.lng();
        try {
            var result = loader.loadCsv(HEADER.strip() + ",type\n"
                    + city.slug() + ",Old Market,Stalls.,free-activities,Old Market,,," + at + ",landmark,,,,Market\n"
                    + city.slug() + ",Odd Place,Odd.,free-activities,Odd Place,,," + at + ",venue,,,,spaceport\n", "t.csv", null);
            assertEquals(java.util.List.of("t.csv:3: unknown type"), result.errors());
            assertEquals("market", db.value("SELECT venue_type FROM irl.venues WHERE id = :id", Db.p("id", venueNamed(city, "Old Market")), String.class));
        } finally {
            removeCurated();
        }
    }

    @Test
    void aMissingDirectoryOrAWrongHeaderLoadsNothing(@TempDir Path root) throws Exception {
        assertEquals(0, loader.loadDirectory(root.resolve("absent")).eventsCreated());
        var wrong = loader.loadCsv("name,lat\nx,1\n", "bad.csv", null);
        assertEquals(0, wrong.eventsCreated());
        assertTrue(wrong.errors().get(0).startsWith("bad.csv: missing column"), wrong.errors().toString());
    }
}
