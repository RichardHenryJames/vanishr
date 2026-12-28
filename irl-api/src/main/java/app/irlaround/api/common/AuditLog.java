package app.irlaround.api.common;

import java.util.Map;
import java.util.UUID;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

/** Append-only record of moderator and admin actions. */
@Component
public class AuditLog {
    private final Db db;
    private final ObjectMapper json;

    public AuditLog(Db db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    public void record(UUID actor, String action, String targetType, String targetId, Map<String, Object> meta) {
        String metadata;
        try {
            metadata = json.writeValueAsString(meta == null ? Map.of() : meta);
        } catch (JsonProcessingException e) {
            metadata = "{}";
        }
        db.update("INSERT INTO irl.audit_log (actor_id, action, target_type, target_id, meta) VALUES (:a, :act, :tt, :ti, cast(:m AS jsonb))",
                Db.p("a", actor, "act", action, "tt", targetType, "ti", targetId, "m", metadata));
    }
}
