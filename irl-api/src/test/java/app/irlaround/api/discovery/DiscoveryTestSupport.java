package app.irlaround.api.discovery;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.testing.IrlIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;

/** Fixtures for the discovery tests: cities, venues, organizers and events inserted straight into the database. */
public abstract class DiscoveryTestSupport extends IrlIntegrationTest {
    @Autowired protected app.irlaround.api.events.EventJobs eventJobs;

    /** A new live city (own slug and centre) so tests never see each other's events. */
    protected record City(UUID id, String slug, double lat, double lng) { }

    protected City newCity(String prefix) {
        return newCity(prefix, "Asia/Kolkata", 12.9716, 77.5946);
    }

    /** Test cities are hidden again after each test, so tests that count the live cities see only the real ones. */
    @AfterEach
    void hideTestCities() {
        db.update("UPDATE irl.cities SET status = 'hidden' WHERE sort_order = 900", Db.p());
    }

    protected City newCity(String prefix, String timezone, double lat, double lng) {
        String slug = (prefix + Text.random("abcdefghjkmnpqrstuvwxyz", 6)).toLowerCase();
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.cities (id, slug, name, country_code, timezone, currency, locale, center, radius_km, status, sort_order) VALUES (:id, :slug, :name, 'IN', :tz, 'INR', 'en', "
                        + "ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, 40, 'live', 900)",
                Db.p("id", id, "slug", slug, "name", "Test " + slug, "tz", timezone, "lat", lat, "lng", lng));
        return new City(id, slug, lat, lng);
    }

    protected UUID organizer(TestUser owner, String name, boolean verified) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.organizers (id, owner_id, slug, name, verification_status, verified_at) VALUES (:id, :o, :slug, :name, :v, CASE WHEN :ver THEN now() ELSE NULL END)",
                Db.p("id", id, "o", owner.id(), "slug", "t-" + Text.random("abcdefghjkmnpqrstuvwxyz23456789", 10), "name", name, "v", verified ? "verified" : "none", "ver", verified));
        db.update("INSERT INTO irl.organizer_members (organizer_id, user_id, role) VALUES (:o, :u, 'owner')", Db.p("o", id, "u", owner.id()));
        return id;
    }

    protected void addMember(UUID organizer, TestUser user) {
        db.update("INSERT INTO irl.organizer_members (organizer_id, user_id, role) VALUES (:o, :u, 'editor')", Db.p("o", organizer, "u", user.id()));
    }

    protected void follow(TestUser follower, TestUser followee) {
        db.update("INSERT INTO irl.follows (follower_id, followee_id, status) VALUES (:a, :b, 'accepted') ON CONFLICT DO NOTHING", Db.p("a", follower.id(), "b", followee.id()));
    }

    /** Each follows the other: what opens followers-only activity. */
    protected void friends(TestUser one, TestUser other) {
        follow(one, other);
        follow(other, one);
    }

    protected void block(TestUser blocker, TestUser blocked) {
        db.update("INSERT INTO irl.blocks (blocker_id, blocked_id) VALUES (:a, :b) ON CONFLICT DO NOTHING", Db.p("a", blocker.id(), "b", blocked.id()));
    }

    protected void setProfile(TestUser user, String visibility, String activityVisibility) {
        db.update("INSERT INTO irl.user_profiles (user_id, visibility, activity_visibility) VALUES (:u, :v, :a) ON CONFLICT (user_id) DO UPDATE SET visibility = :v, activity_visibility = :a",
                Db.p("u", user.id(), "v", visibility, "a", activityVisibility));
    }

    /** Builder-style event fixture. */
    protected final class EventFixture {
        UUID city;
        String title = "Test event " + Text.random("abcdefghjkmnpqrstuvwxyz", 8);
        String category = "music-concerts";
        Instant startsAt = Instant.now().plus(Duration.ofDays(2));
        Instant endsAt;
        String status = "published";
        String visibility = "public";
        String confidence = "confirmed";
        UUID venue;
        UUID organizer;
        UUID createdBy;
        double lat = 12.9716, lng = 77.5946;
        boolean free;
        BigDecimal min, max;
        int saves, interested, going, shares;
        Instant publishedAt = Instant.now().minus(Duration.ofDays(10));
        String description;
        String locationName;

        EventFixture city(City c) { this.city = c.id(); this.lat = c.lat(); this.lng = c.lng(); return this; }
        EventFixture title(String t) { this.title = t; return this; }
        EventFixture category(String c) { this.category = c; return this; }
        EventFixture at(Instant s) { this.startsAt = s; return this; }
        EventFixture ends(Instant e) { this.endsAt = e; return this; }
        EventFixture status(String s) { this.status = s; return this; }
        EventFixture visibility(String v) { this.visibility = v; return this; }
        EventFixture confidence(String c) { this.confidence = c; return this; }
        EventFixture venue(UUID v) { this.venue = v; return this; }
        EventFixture organizer(UUID o) { this.organizer = o; return this; }
        EventFixture by(TestUser u) { this.createdBy = u.id(); return this; }
        EventFixture where(double lat, double lng) { this.lat = lat; this.lng = lng; return this; }
        EventFixture free() { this.free = true; return this; }
        EventFixture price(String min, String max) { this.min = min == null ? null : new BigDecimal(min); this.max = max == null ? null : new BigDecimal(max); return this; }
        EventFixture counts(int saves, int interested, int going, int shares) { this.saves = saves; this.interested = interested; this.going = going; this.shares = shares; return this; }
        EventFixture published(Instant t) { this.publishedAt = t; return this; }
        EventFixture description(String d) { this.description = d; return this; }
        EventFixture place(String n) { this.locationName = n; return this; }
        EventFixture suggestion() { this.confidence = "suggestion"; this.startsAt = null; return this; }

        UUID save() {
            UUID id = UUID.randomUUID();
            String slug = app.irlaround.api.events.EventKeys.slugBase(title) + "-" + Text.slugSuffix() + Text.slugSuffix();
            db.update("INSERT INTO irl.events (id, city_id, slug, title, description, primary_category_id, venue_id, organizer_id, created_by, location, location_name, starts_at, ends_at, "
                            + "price_min, price_max, is_free, visibility, confidence, status, interested_count, going_count, save_count, share_count, published_at, dedupe_key) "
                            + "VALUES (:id, :city, :slug, :title, :description, :cat, :venue, :org, :by, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, :place, :starts, :ends, :min, :max, "
                            + ":free, :vis, :conf, :status, :interested, :going, :saves, :shares, :published, :key)",
                    withTimes(Db.p("id", id, "city", city, "slug", slug, "title", title, "description", description, "cat", category, "venue", venue, "org", organizer, "by", createdBy,
                            "lat", lat, "lng", lng, "place", locationName, "min", min, "max", max, "free", free, "vis", visibility, "conf", confidence, "status", status,
                            "interested", interested, "going", going, "saves", saves, "shares", shares, "key", "t:" + id)));
            return id;
        }

        private org.springframework.jdbc.core.namedparam.MapSqlParameterSource withTimes(org.springframework.jdbc.core.namedparam.MapSqlParameterSource p) {
            Db.add(p, "starts", startsAt);
            Db.add(p, "ends", endsAt);
            Db.add(p, "published", publishedAt);
            return p;
        }
    }

    protected EventFixture event(City city) {
        return new EventFixture().city(city);
    }

    protected UUID venue(City city, String name, double lat, double lng, String type, double popularity) {
        return venue(city, name, lat, lng, type, popularity, "active", "user");
    }

    protected UUID venue(City city, String name, double lat, double lng, String type, double popularity, String status, String source) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.venues (id, city_id, slug, name, locality, location, status, venue_type, source, popularity, confidence, attribution) VALUES (:id, :city, :slug, :name, :loc, "
                        + "ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, :status, :type, :source, :pop, 'confirmed', :attr)",
                Db.p("id", id, "city", city.id(), "slug", app.irlaround.api.venues.VenueService.slugBase(name) + "-" + Text.slugSuffix() + Text.slugSuffix(), "name", name, "loc", "Testville",
                        "lat", lat, "lng", lng, "status", status, "type", type, "source", source, "pop", popularity, "attr", source.equals("osm") ? "© OpenStreetMap contributors" : null));
        return id;
    }

    protected void attend(UUID event, TestUser user, String status) {
        db.update("INSERT INTO irl.event_attendees (event_id, user_id, status) VALUES (:e, :u, :s) ON CONFLICT (event_id, user_id) DO UPDATE SET status = :s", Db.p("e", event, "u", user.id(), "s", status));
        recount(event);
    }

    protected void recount(UUID event) {
        db.update("UPDATE irl.events e SET going_count = (SELECT count(*) FROM irl.event_attendees a WHERE a.event_id = e.id AND a.status = 'going'), "
                + "interested_count = (SELECT count(*) FROM irl.event_attendees a WHERE a.event_id = e.id AND a.status = 'interested'), "
                + "save_count = (SELECT count(*) FROM irl.event_saves s WHERE s.event_id = e.id) WHERE e.id = :e", Db.p("e", event));
    }

    protected int intOf(String sql, Object... params) {
        return (int) db.count(sql, Db.p(params));
    }

    protected static List<String> texts(JsonNode array, String field) {
        java.util.ArrayList<String> out = new java.util.ArrayList<>();
        array.forEach(n -> out.add(field == null ? n.asText() : n.get(field).asText()));
        return out;
    }

    protected static Map<String, Object> map(Object... pairs) {
        java.util.LinkedHashMap<String, Object> m = new java.util.LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) m.put((String) pairs[i], pairs[i + 1]);
        return m;
    }

    protected UUID cityIdOf(String slug) {
        return db.one("SELECT id FROM irl.cities WHERE slug = :s", Db.p("s", slug), (rs, i) -> Db.uuid(rs, "id")).orElseThrow();
    }
}
