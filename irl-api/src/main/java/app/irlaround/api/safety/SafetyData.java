package app.irlaround.api.safety;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/**
 * Account deletion and data export for the safety tables.
 *
 * <p>Reports the person filed that were never acted on (open, reviewing, dismissed) are deleted. Reports that led to action keep the
 * reporter's id: they are part of the safety record of the person who was reported, which is a legitimate interest we rely on, and
 * the account row they point to has already been anonymised. Reports <em>about</em> the person and the moderation history against them
 * are kept for the same reason. Staff audit entries keep the staff member's id.
 */
@Component
public class SafetyData implements Spi.ErasureContributor, Spi.ExportContributor {
    private final Db db;

    public SafetyData(Db db) {
        this.db = db;
    }

    @Override
    public void erase(UUID userId) {
        db.update("DELETE FROM irl.reports WHERE reporter_id = :u AND status IN ('open', 'reviewing', 'dismissed')", Db.p("u", userId));
    }

    @Override
    public Map<String, Object> export(UUID userId) {
        List<Map<String, Object>> filed = db.list("SELECT id, target_type, target_id, reason, details, status, created_at, resolved_at FROM irl.reports "
                        + "WHERE reporter_id = :u ORDER BY created_at DESC, id", Db.p("u", userId), (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", Db.uuid(rs, "id"));
                    row.put("targetType", rs.getString("target_type"));
                    row.put("targetId", rs.getString("target_id"));
                    row.put("reason", rs.getString("reason"));
                    row.put("details", rs.getString("details"));
                    row.put("status", rs.getString("status"));
                    row.put("createdAt", Db.instant(rs, "created_at"));
                    row.put("resolvedAt", Db.instant(rs, "resolved_at"));
                    return row;
                });
        List<Map<String, Object>> against = db.list("SELECT action, created_at FROM irl.moderation_actions WHERE target_type = 'user' AND target_id = :u "
                        + "ORDER BY created_at DESC, id", Db.p("u", userId.toString()), (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("action", rs.getString("action"));
                    row.put("at", (Instant) Db.instant(rs, "created_at"));
                    return row;
                });
        Map<String, Object> section = new LinkedHashMap<>();
        section.put("reportsFiled", filed);
        section.put("moderationActionsAboutYou", against);
        section.put("reportsAboutYou", db.count("SELECT count(*) FROM irl.reports WHERE target_type = 'user' AND target_id = :u", Db.p("u", userId.toString())));
        return Map.of("safety", section);
    }
}
