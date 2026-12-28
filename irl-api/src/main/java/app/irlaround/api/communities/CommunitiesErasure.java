package app.irlaround.api.communities;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/**
 * Account deletion for communities: owned communities pass to the longest-serving moderator or member (or are removed when nobody
 * is left), memberships go and every touched community is recounted. Posts stay, shown as written by "Deleted user".
 */
@Component
public class CommunitiesErasure implements Spi.ErasureContributor, Spi.ExportContributor {
    private final Db db;

    public CommunitiesErasure(Db db) {
        this.db = db;
    }

    @Override
    public void erase(UUID userId) {
        List<UUID> owned = db.column("SELECT id FROM irl.communities WHERE owner_id = :u AND status <> 'removed' ORDER BY created_at", Db.p("u", userId), UUID.class);
        for (UUID community : owned) {
            db.list("SELECT 1 FROM irl.communities WHERE id = :id FOR UPDATE", Db.p("id", community), (rs, i) -> 1);
            var heir = db.one("SELECT cm.user_id FROM irl.community_members cm JOIN irl.users u ON u.id = cm.user_id AND u.status = 'active' "
                            + "WHERE cm.community_id = :c AND cm.user_id <> :u AND cm.status = 'active' ORDER BY (cm.role = 'moderator') DESC, cm.joined_at, cm.user_id LIMIT 1",
                    Db.p("c", community, "u", userId), (rs, i) -> Db.uuid(rs, "user_id"));
            if (heir.isPresent()) {
                db.update("UPDATE irl.community_members SET role = 'owner' WHERE community_id = :c AND user_id = :h", Db.p("c", community, "h", heir.get()));
                db.update("UPDATE irl.communities SET owner_id = :h, updated_at = now() WHERE id = :c", Db.p("c", community, "h", heir.get()));
            } else {
                db.update("UPDATE irl.communities SET status = 'removed', owner_id = NULL, updated_at = now() WHERE id = :c", Db.p("c", community));
            }
        }
        List<UUID> memberOf = db.column("SELECT community_id FROM irl.community_members WHERE user_id = :u", Db.p("u", userId), UUID.class);
        db.update("DELETE FROM irl.community_members WHERE user_id = :u", Db.p("u", userId));
        if (!memberOf.isEmpty()) {
            db.update("UPDATE irl.communities c SET member_count = (SELECT count(*) FROM irl.community_members m WHERE m.community_id = c.id AND m.status = 'active') "
                    + "WHERE c.id IN (:ids)", Db.p("ids", memberOf));
        }
        db.update("DELETE FROM irl.invitations WHERE (inviter_id = :u OR invitee_id = :u) AND kind = 'community'", Db.p("u", userId));
        db.update("UPDATE irl.communities SET owner_id = NULL WHERE owner_id = :u", Db.p("u", userId));
    }

    @Override
    public Map<String, Object> export(UUID userId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("memberships", db.list("SELECT c.name, cm.role, cm.status, cm.joined_at FROM irl.community_members cm JOIN irl.communities c ON c.id = cm.community_id "
                + "WHERE cm.user_id = :u ORDER BY cm.joined_at DESC LIMIT 1000", Db.p("u", userId), (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("community", rs.getString("name"));
            row.put("role", rs.getString("role"));
            row.put("status", rs.getString("status"));
            row.put("joinedAt", Db.instant(rs, "joined_at"));
            return row;
        }));
        out.put("posts", db.list("SELECT c.name, p.body, p.status, p.created_at FROM irl.community_posts p JOIN irl.communities c ON c.id = p.community_id "
                + "WHERE p.author_id = :u ORDER BY p.created_at DESC LIMIT 5000", Db.p("u", userId), (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("community", rs.getString("name"));
            row.put("body", rs.getString("body"));
            row.put("status", rs.getString("status"));
            row.put("createdAt", Db.instant(rs, "created_at"));
            return row;
        }));
        return out;
    }
}
