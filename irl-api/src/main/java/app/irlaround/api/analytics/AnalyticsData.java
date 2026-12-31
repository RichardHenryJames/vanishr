package app.irlaround.api.analytics;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/**
 * Deletion and export for analytics. Deleting an account cuts the link between the person and their events: the user id on raw
 * rows is set to null and the person's active days are removed. The events themselves stay as anonymous product statistics.
 */
@Component
public class AnalyticsData implements Spi.ErasureContributor, Spi.ExportContributor {
    static final int EXPORTED_EVENTS = 500;
    private final Db db;

    public AnalyticsData(Db db) {
        this.db = db;
    }

    @Override
    public void erase(UUID userId) {
        db.update("UPDATE irl.analytics_events SET user_id = NULL WHERE user_id = :u", Db.p("u", userId));
        db.update("DELETE FROM irl.analytics_actor_days WHERE actor = :u", Db.p("u", userId));
    }

    @Override
    public Map<String, Object> export(UUID userId) {
        long total = db.count("SELECT count(*) FROM irl.analytics_events WHERE user_id = :u", Db.p("u", userId));
        List<Map<String, Object>> recent = db.list("SELECT occurred_at, name, surface, platform, props::text AS props, utm_source, utm_medium, utm_campaign, "
                + "referrer_host FROM irl.analytics_events WHERE user_id = :u ORDER BY occurred_at DESC, id DESC LIMIT " + EXPORTED_EVENTS, Db.p("u", userId), (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("at", (Instant) Db.instant(rs, "occurred_at"));
                    row.put("name", rs.getString("name"));
                    row.put("surface", rs.getString("surface"));
                    row.put("platform", rs.getString("platform"));
                    row.put("props", rs.getString("props"));
                    row.put("utmSource", rs.getString("utm_source"));
                    row.put("utmMedium", rs.getString("utm_medium"));
                    row.put("utmCampaign", rs.getString("utm_campaign"));
                    row.put("referrerHost", rs.getString("referrer_host"));
                    return row;
                });
        Map<String, Object> section = new LinkedHashMap<>();
        section.put("eventsRecorded", total);
        section.put("mostRecent", recent);
        return Map.of("analytics", section);
    }
}
