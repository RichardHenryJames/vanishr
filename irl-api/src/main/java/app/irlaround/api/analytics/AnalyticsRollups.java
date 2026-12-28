package app.irlaround.api.analytics;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.Db;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Nightly rollup of raw analytics into compact daily tables (days are UTC). Rolling up a day replaces its rows, so running it
 * twice, or running it while a late event arrives, gives the same result. Raw rows older than the retention window are gone, so
 * those days can no longer be rebuilt and are left alone.
 */
@Service
public class AnalyticsRollups {
    /** Stands in for "no city" and "unknown platform" because both are part of analytics_daily's primary key. */
    public static final UUID NO_CITY = new UUID(0, 0);
    public static final String UNKNOWN_PLATFORM = "unknown";
    /** Pseudo event name holding the number of active people per day (platform "all"). */
    public static final String ACTIVE = "_active";
    /** How many recent days are always rebuilt, because events may arrive up to a day late. */
    static final int ALWAYS_REBUILD_DAYS = 3;

    private final Db db;
    private final Clock clock;
    private final IrlProperties properties;
    private final TransactionTemplate transaction;

    public AnalyticsRollups(Db db, Clock clock, IrlProperties properties, PlatformTransactionManager transactions) {
        this.db = db;
        this.clock = clock;
        this.properties = properties;
        this.transaction = new TransactionTemplate(transactions);
    }

    public LocalDate today() {
        return clock.instant().atZone(ZoneOffset.UTC).toLocalDate();
    }

    /** First UTC day that is still read from the raw table (today and the six days before it). */
    public LocalDate rawStart() {
        return today().minusDays(6);
    }

    /** Rebuilds the rollups of one day. @return rows written per table, or zeros when the day is outside the retention window */
    public Map<String, Long> rollupDay(LocalDate day) {
        if (day.isAfter(today())) throw new IllegalArgumentException("A future day can't be rolled up");
        if (day.isBefore(today().minusDays(Math.max(1, properties.analyticsRetentionDays()) - 1L))) return Map.of("skipped", 1L);
        return transaction.execute(status -> rebuild(day));
    }

    private Map<String, Long> rebuild(LocalDate day) {
        Map<String, Long> counts = new LinkedHashMap<>();
        db.value("SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(:k))) l", Db.p("k", "analytics-rollup:" + day), Integer.class);
        Instant from = day.atStartOfDay().toInstant(ZoneOffset.UTC), to = day.plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        MapSqlParameterSource p = Db.p("day", java.sql.Date.valueOf(day), "from", from, "to", to, "nil", NO_CITY, "unknown", UNKNOWN_PLATFORM, "active", ACTIVE);

        db.update("DELETE FROM irl.analytics_daily WHERE day = :day", p);
        // grouped by position: each named parameter becomes its own placeholder, so a repeated coalesce() would not match
        counts.put("daily", (long) db.update("INSERT INTO irl.analytics_daily (day, name, city_id, platform, events, users) "
                + "SELECT :day, name, coalesce(city_id, :nil), coalesce(platform, :unknown), count(*), count(DISTINCT coalesce(user_id, anon_id)) "
                + "FROM irl.analytics_events WHERE occurred_at >= :from AND occurred_at < :to GROUP BY 2, 3, 4", p));
        counts.put("daily", counts.get("daily") + db.update("INSERT INTO irl.analytics_daily (day, name, city_id, platform, events, users) "
                + "SELECT :day, :active, coalesce(city_id, :nil), 'all', count(*), count(DISTINCT coalesce(user_id, anon_id)) "
                + "FROM irl.analytics_events WHERE occurred_at >= :from AND occurred_at < :to AND city_id IS NOT NULL GROUP BY city_id", p));
        // the overall row is always written, even for a quiet day: it is also the marker that the day was rolled up
        counts.put("daily", counts.get("daily") + db.update("INSERT INTO irl.analytics_daily (day, name, city_id, platform, events, users) "
                + "SELECT :day, :active, :nil, 'all', count(*), count(DISTINCT coalesce(user_id, anon_id)) "
                + "FROM irl.analytics_events WHERE occurred_at >= :from AND occurred_at < :to", p));

        db.update("DELETE FROM irl.analytics_actor_days WHERE day = :day", p);
        counts.put("actors", (long) db.update("INSERT INTO irl.analytics_actor_days (day, actor, is_user, city_id) "
                + "SELECT :day, coalesce(user_id, anon_id), (user_id IS NOT NULL), (array_agg(city_id) FILTER (WHERE city_id IS NOT NULL))[1] "
                + "FROM irl.analytics_events WHERE occurred_at >= :from AND occurred_at < :to AND coalesce(user_id, anon_id) IS NOT NULL "
                + "GROUP BY coalesce(user_id, anon_id), (user_id IS NOT NULL)", p));

        db.update("DELETE FROM irl.analytics_entity_days WHERE day = :day", p);
        counts.put("entities", (long) db.update("INSERT INTO irl.analytics_entity_days (day, entity_type, entity_id, name, events) "
                + "SELECT :day, entity_type, entity_id, name, count(*) FROM irl.analytics_events WHERE occurred_at >= :from AND occurred_at < :to "
                + "AND entity_type IS NOT NULL AND entity_id IS NOT NULL GROUP BY entity_type, entity_id, name", p));
        return counts;
    }

    /** The nightly entry point: the last few days again, plus any day inside the retention window that was never rolled up. */
    public Map<String, Long> rollupRecent() {
        long days = 0, rows = 0;
        LocalDate today = today();
        LocalDate oldest = today.minusDays(Math.max(1, properties.analyticsRetentionDays()) - 1L);
        for (LocalDate day = oldest; day.isBefore(today); day = day.plusDays(1)) {
            boolean recent = !day.isBefore(today.minusDays(ALWAYS_REBUILD_DAYS));
            if (!recent && db.exists("SELECT 1 FROM irl.analytics_daily WHERE day = :d AND name = :a AND city_id = :nil AND platform = 'all'",
                    Db.p("d", java.sql.Date.valueOf(day), "a", ACTIVE, "nil", NO_CITY))) continue;
            Map<String, Long> done = rollupDay(day);
            days++;
            rows += done.getOrDefault("daily", 0L) + done.getOrDefault("actors", 0L) + done.getOrDefault("entities", 0L);
        }
        return Map.of("days", days, "rows", rows);
    }
}
