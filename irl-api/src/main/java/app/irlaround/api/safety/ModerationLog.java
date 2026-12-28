package app.irlaround.api.safety;

import java.util.UUID;
import app.irlaround.api.common.Db;
import org.springframework.stereotype.Component;

/** Rows in irl.moderation_actions: what staff did, to what, and because of which report. */
@Component
public class ModerationLog {
    private final Db db;

    public ModerationLog(Db db) {
        this.db = db;
    }

    /** @param action one of the values allowed by the table's check constraint */
    public void record(UUID moderator, String action, String targetType, String targetId, UUID reportId, String reason) {
        db.update("INSERT INTO irl.moderation_actions (moderator_id, action, target_type, target_id, report_id, reason) "
                        + "VALUES (:m, :a, :tt, :ti, :r, :reason)",
                Db.p("m", moderator, "a", action, "tt", targetType, "ti", targetId, "r", reportId,
                        "reason", reason == null ? null : reason.substring(0, Math.min(1000, reason.length()))));
    }
}
