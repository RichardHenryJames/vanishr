package app.irlaround.api.messaging;

/**
 * SQL pieces that keep per-conversation reads of {@code irl.messages m} on {@code messages_conversation_idx}.
 * <p>
 * With a plain {@code conversation_id = x} Postgres treats the column as constant, drops it from the ordering and may walk
 * {@code messages_pkey} instead, discarding every newer message of every other chat: the cost of polling a large but quiet
 * chat then grows with all traffic on the platform. Writing the same condition as a range keeps the column in the ordering,
 * which only the composite index can provide.
 */
public final class MessageSql {
    public static final String NEWEST_FIRST = " ORDER BY m.conversation_id, m.id DESC";
    public static final String OLDEST_FIRST = " ORDER BY m.conversation_id DESC, m.id";

    private MessageSql() { }

    public static String inConversation(String conversation) {
        return "m.conversation_id >= " + conversation + " AND m.conversation_id <= " + conversation;
    }

    /** The id of the latest message matching {@code where}, or 0. Used instead of {@code max(id)}, which has the same problem. */
    public static String newestId(String where) {
        return "coalesce((SELECT m.id FROM irl.messages m WHERE " + where + NEWEST_FIRST + " LIMIT 1), 0)";
    }
}
