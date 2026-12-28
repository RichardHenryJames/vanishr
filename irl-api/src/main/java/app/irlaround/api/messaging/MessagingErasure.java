package app.irlaround.api.messaging;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/**
 * Account deletion for chats: direct threads are deleted with all their messages; messages in event, plan and community chats stay
 * for the others but lose their text and their sender (the body becomes a removal marker).
 */
@Component
public class MessagingErasure implements Spi.ErasureContributor, Spi.ExportContributor {
    private final Db db;

    public MessagingErasure(Db db) {
        this.db = db;
    }

    @Override
    public void erase(UUID userId) {
        db.update("DELETE FROM irl.conversations WHERE kind = 'dm' AND (dm_key LIKE :first OR dm_key LIKE :second)",
                Db.p("first", userId + ":%", "second", "%:" + userId));
        db.update("UPDATE irl.messages SET body = :marker, sender_id = NULL, client_msg_id = NULL, deleted_at = coalesce(deleted_at, now()) WHERE sender_id = :u",
                Db.p("marker", MessagingService.REMOVED, "u", userId));
        db.update("DELETE FROM irl.conversation_members WHERE user_id = :u", Db.p("u", userId));
    }

    @Override
    public Map<String, Object> export(UUID userId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("messages", db.list("SELECT c.kind, m.body, m.created_at, (m.deleted_at IS NOT NULL) AS deleted FROM irl.messages m JOIN irl.conversations c ON c.id = m.conversation_id "
                + "WHERE m.sender_id = :u ORDER BY m.id DESC LIMIT 5000", Db.p("u", userId), (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("chat", rs.getString("kind"));
            row.put("body", rs.getBoolean("deleted") ? null : rs.getString("body"));
            row.put("sentAt", Db.instant(rs, "created_at"));
            row.put("deleted", rs.getBoolean("deleted"));
            return row;
        }));
        out.put("conversations", db.list("SELECT c.kind, cm.muted, cm.joined_at FROM irl.conversation_members cm JOIN irl.conversations c ON c.id = cm.conversation_id "
                + "WHERE cm.user_id = :u ORDER BY cm.joined_at DESC LIMIT 2000", Db.p("u", userId), (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("kind", rs.getString("kind"));
            row.put("muted", rs.getBoolean("muted"));
            row.put("joinedAt", Db.instant(rs, "joined_at"));
            return row;
        }));
        return out;
    }
}
