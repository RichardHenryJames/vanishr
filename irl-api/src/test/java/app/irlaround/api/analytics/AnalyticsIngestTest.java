package app.irlaround.api.analytics;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.admin.AdminTestSupport;
import app.irlaround.api.common.Db;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class AnalyticsIngestTest extends AdminTestSupport {
    private static Map<String, Object> event(String name) {
        return Map.of("name", name);
    }

    private Map<String, Object> batch(UUID anon, Object... events) {
        return Map.of("anonId", anon.toString(), "platform", "android", "citySlug", "blr", "events", List.of(events));
    }

    private long rows(UUID anon) {
        return db.count("SELECT count(*) FROM irl.analytics_events WHERE anon_id = :a", Db.p("a", anon));
    }

    @Test
    void anonymousBatchesAreAcceptedAndStoredWithoutAUser() throws Exception {
        UUID anon = UUID.randomUUID(), entity = UUID.randomUUID();
        Result result = post("/v1/analytics/events", null, batch(anon, event("app_open"),
                Map.of("name", "event_impression", "entityType", "event", "entityId", entity.toString(), "surface", "home-feed", "props", Map.of("position", 3, "section", "trending"))));
        assertThat(result.status()).isEqualTo(202);
        assertThat(result.body()).isEmpty();
        assertThat(rows(anon)).isEqualTo(2);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE anon_id = :a AND user_id IS NULL AND platform = 'android' AND city_id = :c", Db.p("a", anon, "c", cityId("blr"))))
                .isEqualTo(2);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE anon_id = :a AND name = 'event_impression' AND entity_type = 'event' AND entity_id = :e "
                + "AND surface = 'home-feed' AND props ->> 'section' = 'trending' AND (props ->> 'position')::int = 3", Db.p("a", anon, "e", entity))).isEqualTo(1);
    }

    @Test
    void theUserIdIsRecordedOnlyWithAValidBearerToken() throws Exception {
        TestUser user = newUser("tracked");
        UUID signedIn = UUID.randomUUID(), anonymous = UUID.randomUUID();
        assertThat(post("/v1/analytics/events", user, batch(signedIn, event("app_open"))).status()).isEqualTo(202);
        assertThat(post("/v1/analytics/events", null, batch(anonymous, event("app_open"))).status()).isEqualTo(202);
        assertThat(db.value("SELECT user_id FROM irl.analytics_events WHERE anon_id = :a", Db.p("a", signedIn), UUID.class)).isEqualTo(user.id());
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE anon_id = :a AND user_id IS NULL", Db.p("a", anonymous))).isEqualTo(1);
        // a made-up token is refused, never silently treated as someone
        var forged = MockMvcRequestBuilders.post("/v1/analytics/events").header("Authorization", "Bearer not.a.token").contentType("application/json")
                .content(json.writeValueAsString(batch(UUID.randomUUID(), event("app_open"))));
        assertThat(mvc.perform(forged).andReturn().getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    void unknownNamesAreIgnoredAndTheBatchIsCappedAt50() throws Exception {
        UUID anon = UUID.randomUUID();
        List<Object> events = new ArrayList<>();
        events.add(event("definitely_not_an_event"));
        events.add(event("DROP TABLE"));
        events.add(Map.of("other", "no name at all"));
        for (int i = 0; i < 60; i++) events.add(event("app_open"));
        assertThat(post("/v1/analytics/events", null, batch(anon, events.toArray())).status()).isEqualTo(202);
        assertThat(rows(anon)).isEqualTo(50 - 3); // the three bad items sit inside the first 50 and are dropped
        assertThat(post("/v1/analytics/events", null, batch(UUID.randomUUID())).status()).isEqualTo(202);
        assertThat(post("/v1/analytics/events", null, Map.of()).status()).isEqualTo(202);
        assertThat(post("/v1/analytics/events", null, Map.of("anonId", anon.toString(), "events", List.of(), "somethingNew", true)).status()).isEqualTo(202);
    }

    @Test
    void invalidJsonIsTheOnlyWayToGetAnError() throws Exception {
        assertThat(post("/v1/analytics/events", null, "{not json").status()).isEqualTo(400);
        assertThat(post("/v1/analytics/events", null, "{\"events\": \"nope\"}").status()).isEqualTo(400);
        assertThat(post("/v1/analytics/events", null, "{\"anonId\": \"not-a-uuid\", \"platform\": \"toaster\", \"citySlug\": \"atlantis\", \"events\": [{\"name\": \"app_open\"}]}").status())
                .isEqualTo(202);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE anon_id IS NULL AND platform IS NULL AND city_id IS NULL AND occurred_at > now() - interval '1 minute'",
                Db.p())).isGreaterThanOrEqualTo(1);
    }

    @Test
    void propertiesAreCappedAndCleaned() throws Exception {
        UUID anon = UUID.randomUUID();
        Map<String, Object> props = new java.util.LinkedHashMap<>();
        for (int i = 0; i < 12; i++) props.put("p" + i, "v" + i);
        Map<String, Object> messy = new java.util.LinkedHashMap<>();
        messy.put("ok", "fine");
        messy.put("too_long", "x".repeat(65));
        messy.put("exactly_64", "y".repeat(64));
        messy.put("Bad Key!", "nope");
        messy.put("nested", Map.of("a", 1));
        messy.put("list", List.of(1, 2));
        messy.put("flag", true);
        messy.put("count", 7);
        messy.put("nothing", null);
        post("/v1/analytics/events", null, batch(anon, Map.of("name", "app_open", "props", props), Map.of("name", "search_performed", "props", messy)));
        assertThat(db.value("SELECT (SELECT count(*) FROM jsonb_object_keys(props)) FROM irl.analytics_events WHERE anon_id = :a AND name = 'app_open'", Db.p("a", anon), Integer.class)).isEqualTo(8);
        String kept = db.value("SELECT props::text FROM irl.analytics_events WHERE anon_id = :a AND name = 'search_performed'", Db.p("a", anon), String.class);
        assertThat(kept).contains("\"ok\"").contains("exactly_64").contains("\"flag\"").contains("\"count\"")
                .doesNotContain("too_long").doesNotContain("Bad Key").doesNotContain("nested").doesNotContain("list").doesNotContain("nothing");
        // a property that is not an object at all is simply dropped
        post("/v1/analytics/events", null, "{\"anonId\":\"" + anon + "\",\"events\":[{\"name\":\"map_opened\",\"props\":\"oops\"}]}");
        assertThat(db.value("SELECT props::text FROM irl.analytics_events WHERE anon_id = :a AND name = 'map_opened'", Db.p("a", anon), String.class)).isEqualTo("{}");
    }

    @Test
    void entityFieldsAreOnlyKeptWhenBothAreValid() throws Exception {
        UUID anon = UUID.randomUUID(), entity = UUID.randomUUID();
        post("/v1/analytics/events", null, batch(anon,
                Map.of("name", "venue_view", "entityType", "venue", "entityId", entity.toString()),
                Map.of("name", "event_view", "entityType", "spaceship", "entityId", entity.toString()),
                Map.of("name", "event_click", "entityType", "event", "entityId", "nope"),
                Map.of("name", "event_save", "entityType", "event"),
                Map.of("name", "app_open", "surface", "bad surface <script>")));
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE anon_id = :a AND entity_type IS NOT NULL", Db.p("a", anon))).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE anon_id = :a AND entity_type = 'venue' AND entity_id = :e", Db.p("a", anon, "e", entity))).isEqualTo(1);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE anon_id = :a AND surface IS NOT NULL", Db.p("a", anon))).isZero();
    }

    @Test
    void timestampsAreClampedToADayEitherSideOfNow() throws Exception {
        UUID anon = UUID.randomUUID();
        Instant now = Instant.now();
        String inRange = now.minus(Duration.ofHours(5)).toString();
        post("/v1/analytics/events", null, batch(anon,
                Map.of("name", "app_open", "occurredAt", now.minus(Duration.ofDays(9)).toString()),
                Map.of("name", "city_selected", "occurredAt", now.plus(Duration.ofDays(9)).toString()),
                Map.of("name", "map_opened", "occurredAt", inRange),
                Map.of("name", "venue_view", "occurredAt", "yesterday-ish"),
                Map.of("name", "search_performed")));
        Instant old = db.value("SELECT occurred_at FROM irl.analytics_events WHERE anon_id = :a AND name = 'app_open'", Db.p("a", anon), java.time.OffsetDateTime.class).toInstant();
        Instant future = db.value("SELECT occurred_at FROM irl.analytics_events WHERE anon_id = :a AND name = 'city_selected'", Db.p("a", anon), java.time.OffsetDateTime.class).toInstant();
        Instant exact = db.value("SELECT occurred_at FROM irl.analytics_events WHERE anon_id = :a AND name = 'map_opened'", Db.p("a", anon), java.time.OffsetDateTime.class).toInstant();
        Instant garbage = db.value("SELECT occurred_at FROM irl.analytics_events WHERE anon_id = :a AND name = 'venue_view'", Db.p("a", anon), java.time.OffsetDateTime.class).toInstant();
        assertThat(Duration.between(old, now.minus(Duration.ofDays(1))).abs()).isLessThan(Duration.ofMinutes(2));
        assertThat(Duration.between(future, now.plus(Duration.ofDays(1))).abs()).isLessThan(Duration.ofMinutes(2));
        assertThat(Duration.between(exact, Instant.parse(inRange)).abs()).isLessThan(Duration.ofSeconds(1));
        assertThat(Duration.between(garbage, now).abs()).isLessThan(Duration.ofMinutes(2));
    }

    @Test
    void neitherAnAddressNorABrowserIsEverStored() throws Exception {
        UUID anon = UUID.randomUUID();
        var request = MockMvcRequestBuilders.post("/v1/analytics/events").contentType("application/json").header("User-Agent", "SecretBrowser/9.9 (Spy OS)")
                .header("X-Forwarded-For", "203.0.113.77").header("Referer", "https://secret.example/page").with(r -> {
                    r.setRemoteAddr("198.51.100.23");
                    return r;
                }).content(json.writeValueAsString(batch(anon, event("app_open"))));
        assertThat(mvc.perform(request).andReturn().getResponse().getStatus()).isEqualTo(202);
        String stored = db.value("SELECT row_to_json(e)::text FROM irl.analytics_events e WHERE anon_id = :a", Db.p("a", anon), String.class);
        assertThat(stored).doesNotContain("203.0.113.77").doesNotContain("198.51.100.23").doesNotContain("SecretBrowser").doesNotContain("secret.example");
        List<String> columns = db.column("SELECT column_name FROM information_schema.columns WHERE table_schema = 'irl' AND table_name = 'analytics_events'", Db.p(), String.class);
        assertThat(columns).containsExactlyInAnyOrder("id", "occurred_at", "name", "anon_id", "user_id", "city_id", "entity_type", "entity_id", "surface", "platform", "props",
                "utm_source", "utm_medium", "utm_campaign", "referrer_host");
    }

    @Test
    void campaignFieldsAndTheReferringHostAreKeptButNeverAnAddressOrALink() throws Exception {
        UUID anon = UUID.randomUUID(), other = UUID.randomUUID();
        Map<String, Object> visit = new java.util.HashMap<>(batch(anon, event("app_open")));
        visit.putAll(Map.of("utmSource", "whatsapp", "utmMedium", "social share", "utmCampaign", "someone@example.com", "referrerHost", "WWW.Google.com"));
        assertThat(post("/v1/analytics/events", null, visit).status()).isEqualTo(202);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE anon_id = :a AND utm_source = 'whatsapp' AND utm_medium = 'social share' "
                + "AND utm_campaign IS NULL AND referrer_host = 'www.google.com'", Db.p("a", anon))).isEqualTo(1);
        Map<String, Object> linked = new java.util.HashMap<>(batch(other, event("app_open")));
        linked.put("referrerHost", "https://www.google.com/search?q=secret");
        post("/v1/analytics/events", null, linked);
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE anon_id = :a AND referrer_host IS NULL", Db.p("a", other))).isEqualTo(1);
    }

    @Test
    void thirtyBatchesAMinutePerClient() throws Exception {
        for (int i = 0; i < 30; i++) assertThat(post("/v1/analytics/events", null, batch(UUID.randomUUID(), event("app_open"))).status()).as("batch " + i).isEqualTo(202);
        Result limited = post("/v1/analytics/events", null, batch(UUID.randomUUID(), event("app_open")));
        assertThat(limited.status()).isEqualTo(429);
        assertThat(limited.header("Retry-After")).isNotNull();
        // another client (a signed-in user) has its own allowance
        assertThat(post("/v1/analytics/events", newUser("other"), batch(UUID.randomUUID(), event("app_open"))).status()).isEqualTo(202);
    }
}
