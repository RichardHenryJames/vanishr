package app.irlaround.api.notifications;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/** Notifications the person received, and those other people received because of them (they carry the person's name). */
@Component
public class NotificationsErasure implements Spi.ErasureContributor, Spi.ExportContributor {
    private final Db db;

    public NotificationsErasure(Db db) {
        this.db = db;
    }

    @Override
    public void erase(UUID userId) {
        db.update("DELETE FROM irl.notifications WHERE user_id = :u OR actor_id = :u", Db.p("u", userId));
    }

    @Override
    public Map<String, Object> export(UUID userId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("notifications", db.list("SELECT type, title, body, created_at, read_at FROM irl.notifications WHERE user_id = :u ORDER BY created_at DESC LIMIT 1000",
                Db.p("u", userId), (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("type", rs.getString("type"));
                    row.put("title", rs.getString("title"));
                    row.put("body", rs.getString("body"));
                    row.put("createdAt", Db.instant(rs, "created_at"));
                    row.put("readAt", Db.instant(rs, "read_at"));
                    return row;
                }));
        return out;
    }
}
