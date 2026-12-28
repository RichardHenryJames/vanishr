package app.irlaround.api.admin;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.AuditEntry;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.users.Users;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;

/** Read access to the audit log for staff, newest first. */
@Service
public class AdminAudit {
    private record Row(long id, UUID actor, String action, String targetType, String targetId, Instant createdAt, String meta) { }

    private final Db db;
    private final Users users;
    private final ObjectMapper json;

    public AdminAudit(Db db, Users users, ObjectMapper json) {
        this.db = db;
        this.users = users;
        this.json = json;
    }

    /** @param action exact action ("user.suspend") or a prefix ending in a dot ("user.") */
    public Cursors.Page<AuditEntry> list(String action, String actor, String targetType, String cursor, Integer requestedLimit) {
        int limit = Cursors.limit(requestedLimit);
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        StringBuilder sql = new StringBuilder("SELECT id, actor_id, action, target_type, target_id, created_at, meta::text AS meta FROM irl.audit_log WHERE TRUE");
        String wanted = Text.clean(action);
        if (wanted != null) {
            if (wanted.endsWith(".")) {
                sql.append(" AND action LIKE :action ESCAPE '\\'");
                Db.add(p, "action", wanted.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            } else {
                sql.append(" AND action = :action");
                Db.add(p, "action", wanted);
            }
        }
        if (actor != null && !actor.isBlank()) {
            try {
                Db.add(p, "actor", UUID.fromString(actor));
                sql.append(" AND actor_id = :actor");
            } catch (IllegalArgumentException e) {
                throw ApiException.invalid("actor", "Not a valid id.");
            }
        }
        if (targetType != null && !targetType.isBlank()) {
            sql.append(" AND target_type = :tt");
            Db.add(p, "tt", targetType);
        }
        Keyset.after(sql, p, cursor, "created_at", "id", false, false);
        sql.append(Keyset.order("created_at", "id", false)).append(" LIMIT :limit");
        List<Row> rows = db.list(sql.toString(), p, (rs, i) -> new Row(rs.getLong("id"), Db.uuid(rs, "actor_id"), rs.getString("action"),
                rs.getString("target_type"), rs.getString("target_id"), Db.instant(rs, "created_at"), rs.getString("meta")));
        return Keyset.page(rows, limit, Row::createdAt, Row::id, shown -> {
            Map<UUID, UserSummary> actors = users.summaries(shown.stream().map(Row::actor).toList());
            return shown.stream().map(r -> new AuditEntry(r.id(), actors.get(r.actor()), r.action(), r.targetType(), r.targetId(), r.createdAt(), meta(r.meta()))).toList();
        });
    }

    private JsonNode meta(String text) {
        try {
            return json.readTree(text);
        } catch (java.io.IOException e) {
            return json.createObjectNode();
        }
    }
}
