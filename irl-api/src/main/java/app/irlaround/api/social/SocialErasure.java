package app.irlaround.api.social;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/** Follows and blocks: removed on account deletion, included in the export. */
@Component
public class SocialErasure implements Spi.ErasureContributor, Spi.ExportContributor {
    private final Db db;

    public SocialErasure(Db db) {
        this.db = db;
    }

    @Override
    public void erase(UUID userId) {
        db.update("DELETE FROM irl.follows WHERE follower_id = :u OR followee_id = :u", Db.p("u", userId));
        db.update("DELETE FROM irl.blocks WHERE blocker_id = :u OR blocked_id = :u", Db.p("u", userId));
    }

    @Override
    public Map<String, Object> export(UUID userId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("following", people("SELECT u.username::text AS username, f.status, f.created_at FROM irl.follows f JOIN irl.users u ON u.id = f.followee_id "
                + "WHERE f.follower_id = :u ORDER BY f.created_at DESC LIMIT 5000", userId));
        out.put("followers", people("SELECT u.username::text AS username, f.status, f.created_at FROM irl.follows f JOIN irl.users u ON u.id = f.follower_id "
                + "WHERE f.followee_id = :u ORDER BY f.created_at DESC LIMIT 5000", userId));
        out.put("blocked", people("SELECT u.username::text AS username, 'blocked' AS status, b.created_at FROM irl.blocks b JOIN irl.users u ON u.id = b.blocked_id "
                + "WHERE b.blocker_id = :u ORDER BY b.created_at DESC LIMIT 5000", userId));
        return out;
    }

    private List<Map<String, Object>> people(String sql, UUID user) {
        return db.list(sql, Db.p("u", user), (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("username", rs.getString("username"));
            row.put("status", rs.getString("status"));
            row.put("since", Db.instant(rs, "created_at"));
            return row;
        });
    }
}
