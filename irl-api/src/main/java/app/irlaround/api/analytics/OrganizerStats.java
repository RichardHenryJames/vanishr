package app.irlaround.api.analytics;

import java.sql.Date;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.EventStats;
import app.irlaround.api.model.Dtos.OrganizerAnalytics;
import app.irlaround.api.model.Dtos.StatTotals;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;

/**
 * GET /v1/organizers/{id}/analytics: what the audience did with an organizer's events over the last N days (UTC days, today
 * included). Only members of the organizer may read it. Recent days come from the raw table, older days from the entity rollups.
 */
@Service
public class OrganizerStats {
    public static final int DEFAULT_DAYS = 30;
    public static final int MAX_DAYS = 365;
    private static final int LISTED_EVENTS = 50;
    private static final List<String> NAMES = List.of("event_impression", "event_view", "event_save", "event_interested", "event_going", "event_share");

    private final Db db;
    private final AnalyticsRollups rollups;

    public OrganizerStats(Db db, AnalyticsRollups rollups) {
        this.db = db;
        this.rollups = rollups;
    }

    public OrganizerAnalytics get(UUID organizerId, UUID viewer, Integer requestedDays) {
        int days = requestedDays == null ? DEFAULT_DAYS : requestedDays;
        if (days < 1 || days > MAX_DAYS) throw ApiException.invalid("days", "Use 1 to " + MAX_DAYS + " days.");
        if (!db.exists("SELECT 1 FROM irl.organizers WHERE id = :o", Db.p("o", organizerId))) throw ApiException.notFound();
        if (!db.exists("SELECT 1 FROM irl.organizer_members WHERE organizer_id = :o AND user_id = :u", Db.p("o", organizerId, "u", viewer))) throw ApiException.forbidden();

        LocalDate today = rollups.today(), from = today.minusDays(days - 1L), rawStart = rollups.rawStart();
        MapSqlParameterSource p = Db.p("o", organizerId, "f", Date.valueOf(from), "t", Date.valueOf(today), "rollupEnd", Date.valueOf(rawStart.minusDays(1)),
                "ra", (from.isAfter(rawStart) ? from : rawStart).atStartOfDay().toInstant(ZoneOffset.UTC), "rb", today.plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC),
                "names", NAMES);
        Map<UUID, long[]> stats = new HashMap<>();
        db.list("SELECT entity_id, name, sum(n) AS n FROM ("
                + "SELECT entity_id, name, sum(events) AS n FROM irl.analytics_entity_days WHERE entity_type = 'event' AND day >= :f AND day <= :rollupEnd AND name IN (:names) "
                + "AND entity_id IN (SELECT id FROM irl.events WHERE organizer_id = :o) GROUP BY entity_id, name "
                + "UNION ALL SELECT entity_id, name, count(*) AS n FROM irl.analytics_events WHERE entity_type = 'event' AND occurred_at >= :ra AND occurred_at < :rb "
                + "AND name IN (:names) AND entity_id IN (SELECT id FROM irl.events WHERE organizer_id = :o) GROUP BY entity_id, name) x GROUP BY entity_id, name", p,
                (rs, i) -> {
                    long[] row = stats.computeIfAbsent(Db.uuid(rs, "entity_id"), k -> new long[6]);
                    int index = NAMES.indexOf(rs.getString("name"));
                    if (index >= 0) row[index] += rs.getLong("n");
                    return 0;
                });
        long[] total = new long[6];
        stats.values().forEach(row -> {
            for (int i = 0; i < 6; i++) total[i] += row[i];
        });
        List<EventStats> events = db.list("SELECT e.id, e.title, e.starts_at, e.status, e.slug, c.slug AS city_slug FROM irl.events e JOIN irl.cities c ON c.id = e.city_id "
                        + "WHERE e.organizer_id = :o AND e.status <> 'removed' ORDER BY e.starts_at DESC NULLS LAST, e.id LIMIT " + LISTED_EVENTS, p, (rs, i) -> {
                    UUID id = Db.uuid(rs, "id");
                    long[] row = stats.getOrDefault(id, new long[6]);
                    Instant starts = Db.instant(rs, "starts_at");
                    return new EventStats(id, rs.getString("title"), starts, rs.getString("status"), row[0], row[1], row[2], row[3], row[4], row[5],
                            rs.getString("slug"), rs.getString("city_slug"));
                });
        return new OrganizerAnalytics(new StatTotals(total[0], total[1], total[2], total[3], total[4], total[5]), events);
    }
}
