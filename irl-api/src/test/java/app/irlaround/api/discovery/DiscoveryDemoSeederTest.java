package app.irlaround.api.discovery;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import app.irlaround.api.common.Db;
import app.irlaround.api.events.DemoEventSeeder;
import app.irlaround.api.media.MediaController;
import app.irlaround.api.venues.DemoCovers;
import app.irlaround.api.venues.DemoVenueSeeder;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;

/** Demo organizers, venues and events: all clearly marked as samples, spread over the eight metros, safe to run again. */
class DiscoveryDemoSeederTest extends DiscoveryTestSupport {
    @Autowired DemoVenueSeeder venueSeeder;
    @Autowired DemoEventSeeder eventSeeder;
    @Autowired MediaController media;

    private static final String DEMO_EVENTS = "FROM irl.events e JOIN irl.event_sources s ON s.id = e.source_id AND s.kind = 'demo' AND s.name = 'IRL Around demo data' "
            + "JOIN irl.cities c ON c.id = e.city_id ";

    /** Demo content lives in the real cities, so it is removed again for the other tests. */
    @AfterEach
    void removeDemoData() {
        db.update("DELETE FROM irl.events WHERE source_id IN (SELECT id FROM irl.event_sources WHERE name = 'IRL Around demo data')", Db.p());
        db.update("DELETE FROM irl.venues WHERE source = 'demo' AND slug LIKE 'demo-%'", Db.p());
        db.update("DELETE FROM irl.organizers WHERE slug LIKE 'demo-%'", Db.p());
    }

    private void seed() {
        venueSeeder.seed();
        eventSeeder.seed();
    }

    private long events(String where) {
        return db.count("SELECT count(*) " + DEMO_EVENTS + where, Db.p());
    }

    @Test
    void seedsSamplesInEveryMetroAndASecondRunAddsNothing() {
        assertTrue(venueSeeder.order() < eventSeeder.order(), "venues exist before events");
        seed();

        assertEquals(20, intOf("SELECT count(*) FROM irl.organizers WHERE slug LIKE 'demo-%' AND description LIKE 'Sample%'"));
        assertEquals(66, intOf("SELECT count(*) FROM irl.venues WHERE source = 'demo' AND confidence = 'demo' AND slug LIKE 'demo-%'"));
        assertEquals(150, events(""));
        assertEquals(0, events("WHERE e.confidence <> 'demo' OR e.cover_media_id IS NULL OR e.venue_id IS NULL OR e.ends_at <= e.starts_at"));
        assertEquals(8, db.count("SELECT count(DISTINCT e.city_id) " + DEMO_EVENTS, Db.p()));
        assertEquals(12, db.count("SELECT count(DISTINCT e.primary_category_id) " + DEMO_EVENTS, Db.p()));
        assertTrue(events("WHERE e.status = 'cancelled' AND e.cancelled_reason IS NOT NULL") > 0);
        assertTrue(events("WHERE e.status = 'completed' AND e.starts_at < now()") > 0);
        assertTrue(events("WHERE e.is_free") > 0);
        assertTrue(events("WHERE NOT e.is_free AND e.price_min > 0") > 0);

        ZonedDateTime today = ZonedDateTime.now(ZoneId.of("Asia/Kolkata"));
        String day = "WHERE e.status = 'published' AND (e.starts_at AT TIME ZONE 'Asia/Kolkata')::date = ";
        assertTrue(events(day + "date '" + today.toLocalDate().plusDays(1) + "'") >= 8, "something tomorrow");
        int toSaturday = Math.floorMod(DayOfWeek.SATURDAY.getValue() - today.getDayOfWeek().getValue(), 7);
        assertTrue(events(day + "date '" + today.toLocalDate().plusDays(toSaturday) + "'") > 0, "something this weekend");
        assertEquals(0, events("WHERE e.status = 'published' AND (e.starts_at < now() - interval '1 hour' OR e.starts_at > now() + interval '32 days')"));

        long venues = db.count("SELECT count(*) FROM irl.venues WHERE source = 'demo'", Db.p());
        seed();
        assertEquals(150, events(""));
        assertEquals(venues, db.count("SELECT count(*) FROM irl.venues WHERE source = 'demo'", Db.p()));
        assertEquals(20, intOf("SELECT count(*) FROM irl.organizers WHERE slug LIKE 'demo-%'"));
    }

    @Test
    void demoPeopleGiveEventsAttendanceAndEndedOnesMoveForwardByWholeWeeks() {
        for (int i = 0; i < 6; i++) newUser("demo.fan" + i);
        seed();
        assertTrue(events("WHERE e.going_count > 0 OR e.interested_count > 0 OR e.save_count > 0") > 0);
        assertEquals(0, events("WHERE e.going_count <> (SELECT count(*) FROM irl.event_attendees a WHERE a.event_id = e.id AND a.status = 'going') "
                + "OR e.interested_count <> (SELECT count(*) FROM irl.event_attendees a WHERE a.event_id = e.id AND a.status = 'interested') "
                + "OR e.save_count <> (SELECT count(*) FROM irl.event_saves s WHERE s.event_id = e.id)"), "counters always match the rows");

        UUID id = db.column("SELECT e.id " + DEMO_EVENTS + "WHERE e.status = 'published' ORDER BY e.id LIMIT 1", Db.p(), UUID.class).get(0);
        db.update("UPDATE irl.events SET starts_at = date_trunc('minute', now()) - interval '10 days', ends_at = date_trunc('minute', now()) - interval '10 days' + interval '2 hours', "
                + "status = 'completed' WHERE id = :id", Db.p("id", id));
        Instant before = db.one("SELECT starts_at FROM irl.events WHERE id = :id", Db.p("id", id), (rs, i) -> Db.instant(rs, "starts_at")).orElseThrow();
        long cancelled = events("WHERE e.status = 'cancelled'");
        long past = events("WHERE e.external_id LIKE '%:past:%' AND e.status = 'completed'");

        eventSeeder.seed();

        assertEquals(1, intOf("SELECT count(*) FROM irl.events WHERE id = :id AND status = 'published' AND starts_at > now() AND ends_at = starts_at + interval '2 hours'", "id", id));
        Instant after = db.one("SELECT starts_at FROM irl.events WHERE id = :id", Db.p("id", id), (rs, i) -> Db.instant(rs, "starts_at")).orElseThrow();
        assertEquals(14, java.time.Duration.between(before, after).toDays(), "same weekday and time");
        assertEquals(LocalTime.ofInstant(before, ZoneId.of("UTC")), LocalTime.ofInstant(after, ZoneId.of("UTC")));
        assertEquals(cancelled, events("WHERE e.status = 'cancelled'"));
        assertEquals(past, events("WHERE e.external_id LIKE '%:past:%' AND e.status = 'completed'"), "the past examples stay in the past");
    }

    private static byte[] jpeg(int shade) throws IOException {
        BufferedImage image = new BufferedImage(640, 480, BufferedImage.TYPE_INT_RGB);
        for (int x = 0; x < 640; x++) for (int y = 0; y < 480; y++) image.setRGB(x, y, shade);
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", bytes);
        return bytes.toByteArray();
    }

    @Test
    void coversUseCreditedCategoryPhotosAndNeverAPhotoOfARealPlace(@TempDir Path dir) throws Exception {
        Files.write(dir.resolve("comedy-01.jpg"), jpeg(0x804020));
        Files.write(dir.resolve("palace-01.jpg"), jpeg(0x204080));
        Files.writeString(dir.resolve("manifest.json"), "[{\"file\":\"comedy-01.jpg\",\"kind\":\"category\",\"category\":\"comedy\",\"alt\":\"A mic\",\"attributionText\":\"Photo: A / CC0\"},"
                + "{\"file\":\"palace-01.jpg\",\"kind\":\"place\",\"category\":\"comedy\",\"attributionText\":\"Photo: B / CC0\"}]");
        String previous = System.getProperty("irl.demo.photos");
        System.setProperty("irl.demo.photos", dir.resolve("manifest.json").toString());
        try {
            DemoCovers covers = new DemoCovers(db, media, json);
            UUID host = venueSeeder.ensureHost();
            for (int i = 0; i < 3; i++) {
                for (String category : List.of("comedy", "nightlife")) {
                    UUID cover = covers.coverFor(category, "#6B7280", host, i);
                    String credit = db.one("SELECT attribution FROM irl.media_assets WHERE id = :id", Db.p("id", cover), (rs, n) -> String.valueOf(rs.getString(1))).orElse(null);
                    assertNotNull(credit);
                    // nightlife has no photo of its own, so it gets a neutral generated cover rather than another subject
                    assertEquals(category.equals("comedy") ? "Photo: A / CC0" : "null", credit, category);
                }
            }
        } finally {
            if (previous == null) System.clearProperty("irl.demo.photos");
            else System.setProperty("irl.demo.photos", previous);
        }
    }
}
