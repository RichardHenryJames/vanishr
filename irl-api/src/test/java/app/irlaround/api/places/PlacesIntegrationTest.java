package app.irlaround.api.places;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.testing.IrlIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;

/**
 * Base for the places tests: a clock the test can move (it follows real time until set), and helpers to create isolated cities, places,
 * follows and blocks. Scratch cities are {@code coming_soon} so FoundationTest's "8 live cities" check is unaffected.
 */
@Import(PlacesIntegrationTest.ClockConfig.class)
public abstract class PlacesIntegrationTest extends IrlIntegrationTest {
    public static final String IST = "Asia/Kolkata";

    /** Follows real time until {@link #set} is called; {@code withZone} returns a snapshot, which is all the code under test needs. */
    public static final class MutableClock extends Clock {
        private volatile Instant fixed;

        public void set(Instant instant) { this.fixed = instant; }
        public void reset() { this.fixed = null; }

        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(instant(), zone); }
        @Override public Instant instant() { return fixed != null ? fixed : Instant.now(); }
    }

    @TestConfiguration
    public static class ClockConfig {
        @Bean @Primary public MutableClock testClock() { return new MutableClock(); }
    }

    @Autowired protected MutableClock clock;
    @Autowired protected GoingService goingService;
    @Autowired protected HangoutsService hangoutsService;

    @AfterEach
    void restoreClock() {
        clock.reset();
    }

    /** A signed-in user with a fresh token (tokens expire after 15 minutes of clock time). */
    protected TestUser fresh(TestUser user) {
        return new TestUser(user.id(), user.username(), tokens.issue(user.id()).token());
    }

    protected UUID newCity(String timezone) {
        String slug = "t" + Text.random("abcdefghjkmnpqrstuvwxyz23456789", 8);
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.cities (id, slug, name, country_code, timezone, currency, center, radius_km, status) VALUES (:id, :slug, :name, 'IN', :tz, 'INR', "
                + "ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326)::geography, 40, 'coming_soon')", Db.p("id", id, "slug", slug, "name", "Test " + slug, "tz", timezone));
        return id;
    }

    protected String citySlug(UUID city) {
        return db.value("SELECT slug FROM irl.cities WHERE id = :c", Db.p("c", city), String.class);
    }

    protected UUID newVenue(UUID city, String name, String type, double popularity) {
        return newVenue(city, name, type, popularity, 12.9716, 77.5946);
    }

    protected UUID newVenue(UUID city, String name, String type, double popularity, double lat, double lng) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.venues (id, city_id, slug, name, location, category_ids, kind, status, confidence, source, attribution, venue_type, popularity, osm_ref) "
                        + "VALUES (:id, :city, :slug, :name, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, CAST(:cats AS text[]), 'venue', 'active', 'confirmed', 'osm', "
                        + "'© OpenStreetMap contributors', :type, :pop, :ref)",
                Db.p("id", id, "city", city, "slug", Text.slug(name, 40) + "-" + Text.slugSuffix() + Text.slugSuffix(), "name", name, "lat", lat, "lng", lng,
                        "cats", "{food-cafes}", "type", type, "pop", (float) popularity, "ref", "node/" + Math.abs(id.getMostSignificantBits())));
        return id;
    }

    protected void follow(TestUser follower, TestUser followee) {
        db.update("INSERT INTO irl.follows (follower_id, followee_id, status) VALUES (:a, :b, 'accepted') ON CONFLICT DO NOTHING", Db.p("a", follower.id(), "b", followee.id()));
    }

    /** Each follows the other: what opens followers-only whereabouts. */
    protected void friends(TestUser one, TestUser other) {
        follow(one, other);
        follow(other, one);
    }

    protected void block(TestUser blocker, TestUser blocked) {
        db.update("INSERT INTO irl.blocks (blocker_id, blocked_id) VALUES (:a, :b) ON CONFLICT DO NOTHING", Db.p("a", blocker.id(), "b", blocked.id()));
    }

    protected void profile(TestUser user, String profileVisibility, String goingVisibility) {
        db.update("INSERT INTO irl.user_profiles (user_id, visibility, going_visibility) VALUES (:u, :p, :g) ON CONFLICT (user_id) DO UPDATE SET visibility = :p, going_visibility = :g",
                Db.p("u", user.id(), "p", profileVisibility, "g", goingVisibility));
    }

    protected void setLocale(TestUser user, String locale) {
        db.update("UPDATE irl.users SET locale = :l WHERE id = :u", Db.p("l", locale, "u", user.id()));
    }

    protected LocalDate today(String timezone) {
        return LocalDate.now(clock.withZone(ZoneId.of(timezone)));
    }

    protected Result going(TestUser user, UUID venue, LocalDate date, String visibility) throws Exception {
        return put("/v1/venues/" + venue + "/going", user, body(date, visibility));
    }

    protected java.util.Map<String, Object> body(LocalDate date, String visibility) {
        java.util.Map<String, Object> body = new java.util.LinkedHashMap<>();
        body.put("date", date.toString());
        if (visibility != null) body.put("visibility", visibility);
        return body;
    }

    /** Ids of the people listed on one day of a VenueGoing response. */
    protected static List<String> ids(JsonNode list) {
        java.util.ArrayList<String> out = new java.util.ArrayList<>();
        list.forEach(n -> out.add(n.get("id").asText()));
        return out;
    }

    protected JsonNode day(JsonNode venueGoing, LocalDate date) {
        for (JsonNode d : venueGoing.get("days")) if (d.get("date").asText().equals(date.toString())) return d;
        throw new AssertionError("No day " + date + " in " + venueGoing);
    }
}
