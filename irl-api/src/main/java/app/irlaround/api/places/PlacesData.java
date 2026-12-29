package app.irlaround.api.places;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/**
 * Personal data of the "I'm going" feature. Account deletion removes every entry (they say where a person planned to be) and the
 * notifications that announced them to other people; the export lists the person's own entries.
 */
@Component
public class PlacesData implements Spi.ErasureContributor, Spi.ExportContributor {
    private final Db db;

    public PlacesData(Db db) {
        this.db = db;
    }

    @Override
    public void erase(UUID userId) {
        db.update("DELETE FROM irl.venue_visits WHERE user_id = :u", Db.p("u", userId));
        db.update("DELETE FROM irl.notifications WHERE actor_id = :u AND type IN ('going_friend', 'going_match')", Db.p("u", userId));
        db.update("UPDATE irl.media_assets SET status = 'removed' WHERE id IN (SELECT media_id FROM irl.venue_photos WHERE user_id = :u)", Db.p("u", userId));
        db.update("DELETE FROM irl.venue_photos WHERE user_id = :u", Db.p("u", userId));
    }

    @Override
    public Map<String, Object> export(UUID userId) {
        var rows = db.list("SELECT vv.visit_date, vv.time_window, vv.visibility, vv.note, vv.created_at, v.id AS venue_id, v.name AS venue_name, c.slug AS city_slug "
                        + "FROM irl.venue_visits vv JOIN irl.venues v ON v.id = vv.venue_id JOIN irl.cities c ON c.id = v.city_id WHERE vv.user_id = :u "
                        + "ORDER BY vv.visit_date DESC, v.name", Db.p("u", userId), (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("date", rs.getObject("visit_date", java.time.LocalDate.class).toString());
            row.put("venueId", Db.uuid(rs, "venue_id"));
            row.put("venue", rs.getString("venue_name"));
            row.put("city", rs.getString("city_slug"));
            row.put("window", rs.getString("time_window"));
            row.put("visibility", rs.getString("visibility"));
            row.put("note", rs.getString("note"));
            row.put("createdAt", Db.instant(rs, "created_at"));
            return row;
        });
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("going", rows);
        out.put("placePhotos", db.list("SELECT v.name, p.created_at, p.status FROM irl.venue_photos p JOIN irl.venues v ON v.id = p.venue_id WHERE p.user_id = :u "
                + "ORDER BY p.created_at", Db.p("u", userId), (rs, i) -> Map.of("venue", rs.getString("name"), "addedAt", Db.instant(rs, "created_at"),
                "status", rs.getString("status"))));
        return out;
    }
}
