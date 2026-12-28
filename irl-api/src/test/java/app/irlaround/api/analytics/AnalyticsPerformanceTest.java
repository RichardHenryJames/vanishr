package app.irlaround.api.analytics;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import app.irlaround.api.admin.AdminTestSupport;
import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;

/**
 * One million synthetic analytics rows (in a city of their own, spread over 58 days in time order like real traffic), then the
 * hot paths with EXPLAIN ANALYZE. The plans and timings are printed with the prefix "PERF" and recorded in
 * docs/irl/progress/admin.md. The assertions are deliberately generous (they must hold on a laptop inside a container); the
 * point is that nothing scales with the whole table.
 */
class AnalyticsPerformanceTest extends AdminTestSupport {
    private static final int ROWS = 1_000_000;
    private static final Pattern EXECUTION = Pattern.compile("Execution Time: ([0-9.]+) ms");

    @Autowired AnalyticsRollups rollups;

    private double explain(String label, String sql, MapSqlParameterSource params) {
        List<String> plan = db.column("EXPLAIN (ANALYZE, SUMMARY) " + sql, params, String.class);
        System.out.println("PERF ---- " + label);
        plan.forEach(line -> System.out.println("PERF   " + line));
        Matcher matcher = EXECUTION.matcher(String.join("\n", plan));
        assertThat(matcher.find()).as(label).isTrue();
        double millis = Double.parseDouble(matcher.group(1));
        assertThat(millis).as(label + " (ms)").isLessThan(3000);
        return millis;
    }

    @Test
    void millionRowsStayFastAndOnTheIndexes() throws Exception {
        TestUser mod = moderator();
        String slug = "p" + unique("perf").replace("-", "").substring(0, 8);
        db.update("INSERT INTO irl.cities (slug, name, country_code, timezone, currency, center, status) VALUES (:s, 'Perf city', 'IN', 'Asia/Kolkata', 'INR', "
                + "ST_SetSRID(ST_MakePoint(77.6, 12.97), 4326)::geography, 'hidden')", Db.p("s", slug));
        UUID city = cityId(slug);
        String tag = slug;
        db.update("INSERT INTO irl.events (id, city_id, slug, title, primary_category_id, status, starts_at, published_at, created_by) "
                + "SELECT md5('perf-e-' || :tag || g)::uuid, :c, 'perf-' || g || '-' || :tag, 'Perf event ' || g, 'music-concerts', 'published', now() + interval '5 days', now(), :u "
                + "FROM generate_series(1, 2000) g", Db.p("tag", tag, "c", city, "u", mod.id()));

        long started = System.nanoTime();
        db.update("INSERT INTO irl.analytics_events (occurred_at, name, anon_id, user_id, city_id, entity_type, entity_id, surface, platform, props) "
                + "SELECT now() - interval '58 days' + g * (interval '58 days' / " + ROWS + "), "
                + "(ARRAY['event_impression','event_impression','event_impression','event_impression','event_click','event_view','event_save','app_open','event_share','event_interested'])[1 + g % 10], "
                + "md5('anon-' || (g % 250000))::uuid, NULL, :c, 'event', md5('perf-e-' || :tag || (1 + g % 2000))::uuid, 'home', (ARRAY['android','ios','web'])[1 + g % 3], '{}'::jsonb "
                + "FROM generate_series(1, " + ROWS + ") g", Db.p("c", city, "tag", tag));
        System.out.println("PERF inserted " + ROWS + " rows in " + (System.nanoTime() - started) / 1_000_000 + " ms");
        db.update("ANALYZE irl.analytics_events", Db.p());
        assertThat(db.count("SELECT count(*) FROM irl.analytics_events WHERE city_id = :c", Db.p("c", city))).isEqualTo(ROWS);

        try {
            // Rollups only build days that were never built. Other test classes sharing this database may have rolled days up already.
            for (String table : new String[]{"analytics_daily", "analytics_actor_days", "analytics_entity_days"}) db.update("DELETE FROM irl." + table, Db.p());
            started = System.nanoTime();
            var rolled = rollups.rollupRecent();
            long rollupMillis = (System.nanoTime() - started) / 1_000_000;
            System.out.println("PERF rollupRecent over 58 days (about " + ROWS / 58 + " rows a day): " + rolled + " in " + rollupMillis + " ms");
            assertThat(rolled.get("days")).isGreaterThanOrEqualTo(50);
            db.update("ANALYZE irl.analytics_daily", Db.p());
            db.update("ANALYZE irl.analytics_actor_days", Db.p());
            db.update("ANALYZE irl.analytics_entity_days", Db.p());

            LocalDate today = rollups.today();
            LocalDate rawStart = rollups.rawStart();
            MapSqlParameterSource p = Db.p("c", city, "today", today.atStartOfDay().toInstant(ZoneOffset.UTC), "tomorrow", today.plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC),
                    "rawStart", rawStart.atStartOfDay().toInstant(ZoneOffset.UTC), "rawDate", java.sql.Date.valueOf(rawStart),
                    "a29", java.sql.Date.valueOf(today.minusDays(29)), "to", java.sql.Date.valueOf(today),
                    "meaningful", AnalyticsSummaries.MEANINGFUL, "cutoff", today.minusDays(59).atStartOfDay().toInstant(ZoneOffset.UTC));

            double dau = explain("DAU: distinct actors today (raw)", "SELECT count(DISTINCT coalesce(user_id, anon_id)) FROM irl.analytics_events "
                    + "WHERE occurred_at >= :today AND occurred_at < :tomorrow AND coalesce(user_id, anon_id) IS NOT NULL AND city_id = :c", p);
            explain("last 7 days by day and name (raw)", "SELECT (occurred_at AT TIME ZONE 'UTC')::date AS day, name, count(*) FROM irl.analytics_events "
                    + "WHERE occurred_at >= :rawStart AND occurred_at < :tomorrow AND city_id = :c GROUP BY 1, 2", p);
            explain("weekly meaningful users (raw, 11 names)", "SELECT count(DISTINCT user_id) FROM irl.analytics_events WHERE occurred_at >= :rawStart AND occurred_at < :tomorrow "
                    + "AND name IN (:meaningful) AND user_id IS NOT NULL AND city_id = :c", p);
            explain("MAU: actor days (rollup) union raw", "SELECT count(*) FROM (SELECT actor FROM irl.analytics_actor_days WHERE day >= :a29 AND day <= :to AND day < :rawDate AND city_id = :c "
                    + "UNION SELECT coalesce(user_id, anon_id) FROM irl.analytics_events WHERE occurred_at >= :rawStart AND occurred_at < :tomorrow AND coalesce(user_id, anon_id) IS NOT NULL "
                    + "AND city_id = :c) x", p);
            explain("30 days of counts from analytics_daily", "SELECT day, name, sum(events) FROM irl.analytics_daily WHERE day >= :a29 AND day < :rawDate AND name IN ('event_impression', 'event_click') "
                    + "AND city_id = :c GROUP BY day, name", p);
            explain("retention purge chunk (oldest 10,000 raw rows)", "SELECT id FROM irl.analytics_events WHERE occurred_at < :cutoff ORDER BY occurred_at LIMIT 10000 FOR UPDATE SKIP LOCKED", p);
            explain("entity rollup: top events from analytics_entity_days", "SELECT entity_id, name, sum(events) FROM irl.analytics_entity_days WHERE entity_type = 'event' AND day >= :a29 "
                    + "AND day < :rawDate AND name IN ('event_impression', 'event_save') GROUP BY entity_id, name ORDER BY sum(events) DESC LIMIT 10", p);
            assertThat(dau).as("a one-day window on 1M rows").isLessThan(1500);

            long rollup = System.nanoTime();
            rollups.rollupDay(today.minusDays(1));
            long rollupOne = (System.nanoTime() - rollup) / 1_000_000;
            System.out.println("PERF rollupDay(yesterday) rebuild: " + rollupOne + " ms");
            assertThat(rollupOne).isLessThan(5000);

            get("/v1/admin/analytics?city=" + slug, mod); // warm-up
            for (String range : List.of("", "&from=" + today.minusDays(57))) {
                long t = System.nanoTime();
                Result summary = get("/v1/admin/analytics?city=" + slug + range, mod);
                long millis = (System.nanoTime() - t) / 1_000_000;
                System.out.println("PERF GET /v1/admin/analytics" + (range.isEmpty() ? " (30 days)" : " (58 days)") + ": " + millis + " ms");
                assertThat(summary.status()).isEqualTo(200);
                JsonNode json = summary.json();
                assertThat(json.path("impressions").asLong()).isGreaterThan(100_000);
                assertThat(json.path("topEvents")).hasSize(10);
                assertThat(json.path("mau").asLong()).isGreaterThan(1000);
                assertThat(millis).as("summary over 1M raw rows").isLessThan(4000);
            }
        } finally {
            db.update("DELETE FROM irl.analytics_events WHERE city_id = :c", Db.p("c", city));
            db.update("DELETE FROM irl.analytics_daily WHERE city_id = :c", Db.p("c", city));
            db.update("DELETE FROM irl.analytics_entity_days WHERE entity_id IN (SELECT id FROM irl.events WHERE city_id = :c)", Db.p("c", city));
            db.update("DELETE FROM irl.analytics_actor_days WHERE city_id = :c", Db.p("c", city));
            db.update("DELETE FROM irl.events WHERE city_id = :c", Db.p("c", city));
        }
    }
}
