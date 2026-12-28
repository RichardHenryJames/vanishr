package app.irlaround.api.messaging;

import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What other modules need from messaging: on-demand conversations and system messages. */
@Service
public class ConversationService {
    private final Db db;

    public ConversationService(Db db) {
        this.db = db;
    }

    private static String column(String kind) {
        return switch (kind) {
            case "event" -> "event_id";
            case "plan" -> "plan_id";
            case "community" -> "community_id";
            default -> throw new IllegalArgumentException("Not a group conversation kind");
        };
    }

    /** The conversation for an event, plan or community, created when first needed. */
    @Transactional
    public UUID ensure(String kind, UUID target) {
        String column = column(kind);
        var existing = db.one("SELECT id FROM irl.conversations WHERE kind = :k AND " + column + " = :t", Db.p("k", kind, "t", target), (rs, i) -> Db.uuid(rs, "id"));
        if (existing.isPresent()) return existing.get();
        db.update("INSERT INTO irl.conversations (kind, " + column + ") VALUES (:k, :t) ON CONFLICT DO NOTHING", Db.p("k", kind, "t", target));
        return db.one("SELECT id FROM irl.conversations WHERE kind = :k AND " + column + " = :t", Db.p("k", kind, "t", target), (rs, i) -> Db.uuid(rs, "id"))
                .orElseThrow(ApiException::notFound);
    }

    /** Posts a message from the platform itself (no sender), for example "Final plan: ...". */
    @Transactional
    public void systemMessage(String kind, UUID target, String body) {
        UUID conversation = ensure(kind, target);
        db.update("INSERT INTO irl.messages (conversation_id, kind, body) VALUES (:c, 'system', :b)", Db.p("c", conversation, "b", body));
        db.update("UPDATE irl.conversations SET last_message_at = now() WHERE id = :c", Db.p("c", conversation));
    }

    /** Adds the person to an existing conversation so it shows in their list; a no-op while nobody has opened the chat yet. */
    @Transactional
    public void addMemberIfExists(String kind, UUID target, UUID user) {
        var conversation = db.one("SELECT id FROM irl.conversations WHERE kind = :k AND " + column(kind) + " = :t", Db.p("k", kind, "t", target), (rs, i) -> Db.uuid(rs, "id"));
        conversation.ifPresent(id -> enter(id, user));
    }

    /** Creates or reopens the member row. A new member starts with everything so far counted as read. */
    @Transactional
    public void enter(UUID conversation, UUID user) {
        int reopened = db.update("UPDATE irl.conversation_members SET left_at = NULL, last_read_message_id = "
                        + "(SELECT coalesce(max(id), 0) FROM irl.messages WHERE conversation_id = :c) WHERE conversation_id = :c AND user_id = :u AND left_at IS NOT NULL",
                Db.p("c", conversation, "u", user));
        if (reopened > 0) return;
        db.update("INSERT INTO irl.conversation_members (conversation_id, user_id, last_read_message_id) VALUES (:c, :u, "
                + "(SELECT coalesce(max(id), 0) FROM irl.messages WHERE conversation_id = :c)) ON CONFLICT DO NOTHING", Db.p("c", conversation, "u", user));
    }
}
