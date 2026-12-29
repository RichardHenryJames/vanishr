package app.irlaround.api.social;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.messaging.MessageSql;
import app.irlaround.api.users.Users;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Query plans for the hot paths of this stream on generated data: polling a large but quiet conversation, the conversation and
 * notification lists, and follower lists. The data is deliberately skewed (everyone else's messages and notifications are newer),
 * which is what makes Postgres prefer a global index if a query lets it. Plans are written to irl-api/target/social-explain.txt.
 */
class ExplainTest extends SocialTest {
    private final List<String> report = new ArrayList<>();
    private final List<String> wrong = new ArrayList<>();

    private void plan(String name, String sql, org.springframework.jdbc.core.namedparam.MapSqlParameterSource params, String... mustContain) {
        List<String> lines = db.column("EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY ON) " + sql, params, String.class);
        String text = String.join("\n", lines);
        report.add("== " + name + "\n" + text + "\n");
        for (String expected : mustContain) {
            if (!text.contains(expected)) wrong.add(name + " should use " + expected + " but the plan was:\n" + text);
        }
    }

    @Test
    @Transactional // rolled back, so the bulk rows never reach the database other test classes share
    void hotPathsUseTheirIndexes() throws Exception {
        var star = newUser("star");
        var viewer = newUser("viewer");
        UUID conversation = db.value("INSERT INTO irl.conversations (kind, dm_key) VALUES ('dm', :k) RETURNING id", Db.p("k", UUID.randomUUID() + ":" + UUID.randomUUID()), UUID.class);
        db.update("INSERT INTO irl.conversation_members (conversation_id, user_id) VALUES (:c, :u)", Db.p("c", conversation, "u", viewer.id()));
        // 60k messages in this conversation and 60k elsewhere, 20k notifications, 20k followers
        db.update("INSERT INTO irl.messages (conversation_id, sender_id, body, created_at) SELECT :c, :s, 'm' || g, now() - make_interval(secs => 60000 - g) FROM generate_series(1, 60000) g",
                Db.p("c", conversation, "s", star.id()));
        UUID other = db.value("INSERT INTO irl.conversations (kind, dm_key) VALUES ('dm', :k) RETURNING id", Db.p("k", UUID.randomUUID() + ":" + UUID.randomUUID()), UUID.class);
        db.update("INSERT INTO irl.messages (conversation_id, sender_id, body) SELECT :c, :s, 'o' || g FROM generate_series(1, 60000) g", Db.p("c", other, "s", viewer.id()));
        db.update("INSERT INTO irl.notifications (user_id, type, title, created_at, read_at) SELECT :u, 'system', 'n' || g, now() - make_interval(secs => 20000 - g), "
                + "CASE WHEN g % 50 = 0 THEN NULL ELSE now() END FROM generate_series(1, 20000) g", Db.p("u", viewer.id()));
        db.update("INSERT INTO irl.users (id, username, display_name, referral_code) SELECT gen_random_uuid(), 'bulk' || g || 'x', 'Bulk', 'rc' || g || substr(md5(random()::text), 1, 8) "
                + "FROM generate_series(1, 20000) g", Db.p());
        db.update("INSERT INTO irl.follows (follower_id, followee_id, created_at) SELECT u.id, :s, now() - make_interval(secs => row_number() OVER ()) FROM irl.users u "
                + "WHERE u.username LIKE 'bulk%x' AND u.id <> :s", Db.p("s", star.id()));
        db.update("INSERT INTO irl.follows (follower_id, followee_id, created_at) SELECT :s, u.id, now() - make_interval(secs => row_number() OVER ()) FROM irl.users u "
                + "WHERE u.username LIKE 'bulk%x' LIMIT 5000", Db.p("s", star.id()));
        // newer notifications for everybody else, so the viewer's own are far from the end of any time-ordered index
        db.update("INSERT INTO irl.notifications (user_id, type, title, created_at, read_at) SELECT u.id, 'system', 'x', now() + make_interval(secs => g), now() "
                + "FROM irl.users u CROSS JOIN generate_series(1, 5) g WHERE u.username LIKE 'bulk%x'", Db.p());
        // other people's threads and plans, so that finding one person's own is worth an index
        db.update("INSERT INTO irl.conversations (kind, dm_key) SELECT 'dm', 'bulk:' || g FROM generate_series(1, 20000) g", Db.p());
        db.update("INSERT INTO irl.conversation_members (conversation_id, user_id) SELECT c.id, u.id FROM "
                + "(SELECT id, row_number() OVER () AS n FROM irl.conversations WHERE dm_key LIKE 'bulk:%') c JOIN "
                + "(SELECT id, row_number() OVER () AS n FROM irl.users WHERE username LIKE 'bulk%x') u ON u.n = c.n", Db.p());
        db.update("INSERT INTO irl.squad_plans (creator_id, title, share_token) SELECT u.id, 'Bulk plan', 'bulk-' || u.id FROM irl.users u WHERE u.username LIKE 'bulk%x'", Db.p());
        db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id, role) SELECT id, creator_id, 'host' FROM irl.squad_plans WHERE title = 'Bulk plan'", Db.p());
        db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id) SELECT id, :u FROM irl.squad_plans WHERE title = 'Bulk plan' LIMIT 30", Db.p("u", viewer.id()));
        for (String table : List.of("users", "messages", "notifications", "follows", "conversations", "conversation_members", "squad_plans", "squad_plan_members")) {
            db.update("ANALYZE irl." + table, Db.p());
        }

        long newest = db.value("SELECT " + MessageSql.newestId(MessageSql.inConversation(":c")), Db.p("c", conversation), Long.class);
        String chat = MessageSql.inConversation(":c") + " AND " + Users.notBlocked("m.sender_id", viewer.id());
        var chatParams = Db.p("c", conversation, "viewer", viewer.id(), "after", newest - 5, "before", newest - 1000);
        plan("messages: poll for newer than the last seen", "SELECT m.id, m.sender_id, m.body, m.created_at FROM irl.messages m WHERE " + chat + " AND m.id > :after"
                + MessageSql.OLDEST_FIRST + " LIMIT 31", chatParams, "messages_conversation_idx");
        plan("messages: newest page", "SELECT m.id, m.sender_id, m.body, m.created_at FROM irl.messages m WHERE " + chat + MessageSql.NEWEST_FIRST + " LIMIT 31",
                chatParams, "messages_conversation_idx");
        plan("messages: older page", "SELECT m.id, m.sender_id, m.body, m.created_at FROM irl.messages m WHERE " + chat + " AND m.id < :before" + MessageSql.NEWEST_FIRST
                + " LIMIT 31", chatParams, "messages_conversation_idx");
        plan("messages: latest id", "SELECT " + MessageSql.newestId(MessageSql.inConversation(":c")), chatParams, "messages_conversation_idx");
        plan("conversations: unread count per thread", "SELECT (SELECT count(*) FROM (SELECT 1 FROM irl.messages m WHERE " + MessageSql.inConversation("cm.conversation_id")
                + " AND m.id > :last AND m.sender_id IS DISTINCT FROM :me AND m.deleted_at IS NULL "
                + "AND NOT EXISTS (SELECT 1 FROM irl.blocks ub WHERE (ub.blocker_id = :me AND ub.blocked_id = m.sender_id) OR (ub.blocker_id = m.sender_id AND ub.blocked_id = :me))"
                + MessageSql.OLDEST_FIRST + " LIMIT 100) u) "
                + "FROM irl.conversation_members cm WHERE cm.user_id = :me AND cm.left_at IS NULL", Db.p("last", newest - 40, "me", viewer.id()), "messages_conversation_idx");
        plan("conversations: last message per thread", "SELECT m.id FROM irl.conversations c CROSS JOIN LATERAL (SELECT * FROM irl.messages m WHERE "
                + MessageSql.inConversation("c.id") + " AND " + Users.notBlocked("m.sender_id", viewer.id()) + MessageSql.NEWEST_FIRST + " LIMIT 1) m WHERE c.id = :c",
                chatParams, "messages_conversation_idx");
        plan("conversations: the caller's open threads", "SELECT cm.conversation_id FROM irl.conversation_members cm WHERE cm.user_id = :u AND cm.left_at IS NULL",
                Db.p("u", viewer.id()), "conversation_members_user_idx");
        plan("notifications: first page", "SELECT n.id FROM irl.notifications n WHERE n.user_id = :u ORDER BY n.created_at DESC, n.id DESC LIMIT 21", Db.p("u", viewer.id()), "notifications_user_idx");
        plan("notifications: unread count", "SELECT count(*) FROM irl.notifications n WHERE n.user_id = :u AND n.read_at IS NULL", Db.p("u", viewer.id()), "notifications_unread_idx");
        plan("followers: first page", "SELECT f.follower_id FROM irl.follows f JOIN irl.users u ON u.id = f.follower_id AND u.status = 'active' WHERE f.followee_id = :s AND f.status = 'accepted' "
                + "ORDER BY f.created_at DESC, f.follower_id DESC LIMIT 21", Db.p("s", star.id()), "follows_followee_idx");
        plan("following: first page", "SELECT f.followee_id FROM irl.follows f JOIN irl.users u ON u.id = f.followee_id AND u.status = 'active' WHERE f.follower_id = :s AND f.status = 'accepted' "
                + "ORDER BY f.created_at DESC, f.followee_id DESC LIMIT 21", Db.p("s", star.id()), "follows_follower_idx");
        plan("follow requests: pending for me", "SELECT f.follower_id FROM irl.follows f WHERE f.followee_id = :s AND f.status = 'pending' ORDER BY f.created_at DESC LIMIT 200", Db.p("s", star.id()), "follows_");
        plan("plans: my plans", "SELECT p.id FROM irl.squad_plan_members m JOIN irl.squad_plans p ON p.id = m.plan_id WHERE m.user_id = :u AND m.status IN ('joined', 'invited') "
                + "ORDER BY p.updated_at DESC, p.id DESC LIMIT 21", Db.p("u", viewer.id()), "squad_plan_members_user_idx");
        plan("jobs: voting deadlines due", "SELECT id FROM irl.squad_plans WHERE status = 'voting' AND voting_closes_at <= now() AND deadline_handled_at IS NULL ORDER BY voting_closes_at LIMIT 50",
                Db.p());
        Files.writeString(Path.of("target", "social-explain.txt"), String.join("\n", report));
        assertTrue(wrong.isEmpty(), () -> String.join("\n\n", wrong));
    }
}
