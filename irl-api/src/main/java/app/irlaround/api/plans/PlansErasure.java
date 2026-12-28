package app.irlaround.api.plans;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/**
 * Account deletion for plans: plans the person hosts pass to the longest-standing member, or are cancelled when they are alone;
 * their votes, memberships and invitations (sent and received) are removed. Options they added stay, without a creator.
 */
@Component
public class PlansErasure implements Spi.ErasureContributor, Spi.ExportContributor {
    private final Db db;

    public PlansErasure(Db db) {
        this.db = db;
    }

    @Override
    public void erase(UUID userId) {
        List<UUID> hosted = db.column("SELECT m.plan_id FROM irl.squad_plan_members m WHERE m.user_id = :u AND m.role = 'host' ORDER BY m.plan_id", Db.p("u", userId), UUID.class);
        for (UUID plan : hosted) {
            db.list("SELECT 1 FROM irl.squad_plans WHERE id = :id FOR UPDATE", Db.p("id", plan), (rs, i) -> 1);
            var heir = db.one("SELECT m.user_id FROM irl.squad_plan_members m JOIN irl.users u ON u.id = m.user_id AND u.status = 'active' WHERE m.plan_id = :p "
                            + "AND m.user_id <> :u AND m.status = 'joined' ORDER BY m.joined_at, m.user_id LIMIT 1", Db.p("p", plan, "u", userId),
                    (rs, i) -> Db.uuid(rs, "user_id"));
            if (heir.isPresent()) {
                db.update("UPDATE irl.squad_plan_members SET role = 'host' WHERE plan_id = :p AND user_id = :h", Db.p("p", plan, "h", heir.get()));
            } else {
                db.update("UPDATE irl.squad_plans SET status = 'cancelled', closed_at = coalesce(closed_at, now()), updated_at = now() WHERE id = :p AND status IN ('voting', 'finalized')",
                        Db.p("p", plan));
            }
        }
        db.update("DELETE FROM irl.squad_plan_votes WHERE user_id = :u", Db.p("u", userId));
        db.update("DELETE FROM irl.squad_plan_members m USING irl.invitations i WHERE i.inviter_id = :u AND i.kind = 'plan' AND i.status = 'pending' "
                + "AND i.plan_id = m.plan_id AND i.invitee_id = m.user_id AND m.status = 'invited'", Db.p("u", userId));
        db.update("DELETE FROM irl.squad_plan_members WHERE user_id = :u", Db.p("u", userId));
        db.update("DELETE FROM irl.invitations WHERE inviter_id = :u OR invitee_id = :u", Db.p("u", userId));
        db.update("UPDATE irl.squad_plan_options SET created_by = NULL WHERE created_by = :u", Db.p("u", userId));
    }

    @Override
    public Map<String, Object> export(UUID userId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("plans", db.list("SELECT p.title, p.status, m.role, m.status AS member_status, m.joined_at FROM irl.squad_plan_members m JOIN irl.squad_plans p ON p.id = m.plan_id "
                + "WHERE m.user_id = :u ORDER BY m.joined_at DESC LIMIT 1000", Db.p("u", userId), (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("title", rs.getString("title"));
            row.put("planStatus", rs.getString("status"));
            row.put("role", rs.getString("role"));
            row.put("membership", rs.getString("member_status"));
            row.put("joinedAt", Db.instant(rs, "joined_at"));
            return row;
        }));
        out.put("votes", db.list("SELECT p.title AS plan_title, o.title AS option_title, v.created_at FROM irl.squad_plan_votes v JOIN irl.squad_plan_options o ON o.id = v.option_id "
                + "JOIN irl.squad_plans p ON p.id = v.plan_id WHERE v.user_id = :u ORDER BY v.created_at DESC LIMIT 5000", Db.p("u", userId), (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("plan", rs.getString("plan_title"));
            row.put("option", rs.getString("option_title"));
            row.put("votedAt", Db.instant(rs, "created_at"));
            return row;
        }));
        out.put("invitations", db.list("SELECT i.kind, i.status, i.message, i.created_at, (i.inviter_id = :u) AS sent FROM irl.invitations i WHERE i.inviter_id = :u OR i.invitee_id = :u "
                + "ORDER BY i.created_at DESC LIMIT 2000", Db.p("u", userId), (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("kind", rs.getString("kind"));
            row.put("direction", rs.getBoolean("sent") ? "sent" : "received");
            row.put("status", rs.getString("status"));
            row.put("message", rs.getString("message"));
            row.put("createdAt", Db.instant(rs, "created_at"));
            return row;
        }));
        return out;
    }
}
