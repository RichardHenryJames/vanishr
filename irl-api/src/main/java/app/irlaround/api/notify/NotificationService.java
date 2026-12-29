package app.irlaround.api.notify;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.users.Users;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Creates in-app notifications and sends pushes. The in-app row is always written (unless the actor is the recipient or
 * blocked); the push is sent only when the recipient's preference for that category is on. Every module calls this.
 */
@Component
public class NotificationService {
    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);

    /** Notification type to preference key. Types not listed here (moderation, system) always push. */
    private static final Map<String, String> PREFERENCE = Map.ofEntries(
            Map.entry("follow", "follows"), Map.entry("follow_request", "follows"), Map.entry("invitation", "invites"),
            Map.entry("plan_update", "plans"), Map.entry("plan_vote", "plans"), Map.entry("plan_finalized", "plans"),
            Map.entry("plan_cancelled", "plans"), Map.entry("event_reminder", "reminders"), Map.entry("event_changed", "reminders"),
            Map.entry("event_cancelled", "reminders"), Map.entry("event_approved", "organizer"), Map.entry("event_rejected", "organizer"),
            Map.entry("community_update", "community"), Map.entry("community_join_request", "community"),
            Map.entry("organizer_announcement", "organizer"), Map.entry("organizer_verified", "organizer"),
            Map.entry("organizer_rejected", "organizer"), Map.entry("message", "messages"),
            Map.entry("going_friend", "going"), Map.entry("going_match", "going"));

    private final Db db;
    private final Users users;
    private final PushSender push;
    private final ObjectMapper json;
    private final ExecutorService executor = new ThreadPoolExecutor(1, 2, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<>(256),
            runnable -> { Thread thread = new Thread(runnable, "irl-push"); thread.setDaemon(true); return thread; });

    public NotificationService(Db db, Users users, PushSender push, ObjectMapper json) {
        this.db = db;
        this.users = users;
        this.push = push;
        this.json = json;
    }

    /**
     * @param actorId who caused it (never notified about their own action; blocked pairs are skipped), may be null
     * @param dedupeKey optional; a second notification with the same key for the same user is ignored
     * @return true when a notification row was created
     */
    public boolean create(UUID userId, String type, String title, String body, UUID actorId, TargetRef target, String dedupeKey) {
        if (userId == null || userId.equals(actorId)) return false;
        if (actorId != null && users.blockedEither(userId, actorId)) return false;
        UUID id = UUID.randomUUID();
        int inserted = db.update("INSERT INTO irl.notifications (id, user_id, type, title, body, actor_id, target, dedupe_key) "
                        + "SELECT :id, u.id, :type, :title, :body, :actor, cast(:target AS jsonb), :dedupe FROM irl.users u "
                        + "WHERE u.id = :user AND u.status = 'active' ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING",
                Db.p("id", id, "type", type, "title", title, "body", body, "actor", actorId, "target", targetJson(target), "dedupe", dedupeKey,
                        "user", userId));
        if (inserted == 0) return false;
        if (push.enabled() && pushAllowed(userId, type)) afterCommit(() -> deliver(userId, title, body, target, type));
        return true;
    }

    /**
     * The same notification for many people with one insert, for fan-outs such as "a friend is going". The actor, inactive and
     * blocked recipients are skipped; pushes go out after commit to those whose preference allows them.
     *
     * @return how many notification rows were created
     */
    public int createForAll(List<UUID> userIds, String type, String title, String body, UUID actorId, TargetRef target, String dedupeKey) {
        if (userIds.isEmpty()) return 0;
        List<UUID> created = db.column("INSERT INTO irl.notifications (id, user_id, type, title, body, actor_id, target, dedupe_key) "
                        + "SELECT gen_random_uuid(), u.id, :type, :title, :body, cast(:viewer AS uuid), cast(:target AS jsonb), :dedupe FROM irl.users u "
                        + "WHERE u.id IN (:users) AND u.status = 'active' AND u.id IS DISTINCT FROM cast(:viewer AS uuid) AND " + Users.notBlocked("u.id", actorId)
                        + " ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING RETURNING user_id",
                Db.p("type", type, "title", title, "body", body, "viewer", actorId, "target", targetJson(target), "dedupe", dedupeKey, "users", userIds),
                UUID.class);
        if (!created.isEmpty() && push.enabled()) {
            String key = PREFERENCE.get(type);
            List<UUID> allowed = key == null ? created : db.column("SELECT u.id FROM irl.users u LEFT JOIN irl.user_preferences p ON p.user_id = u.id "
                    + "WHERE u.id IN (:users) AND coalesce((p.notifications ->> :key)::boolean, true)", Db.p("users", created, "key", key), UUID.class);
            if (!allowed.isEmpty()) afterCommit(() -> allowed.forEach(user -> deliver(user, title, body, target, type)));
        }
        return created.size();
    }

    private String targetJson(TargetRef target) {
        try {
            return json.writeValueAsString(target == null ? new TargetRef("none", null, null, null, null) : target);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Notification target could not be written");
        }
    }

    private boolean pushAllowed(UUID userId, String type) {
        String key = PREFERENCE.get(type);
        if (key == null) return true;
        Boolean value = db.one("SELECT (notifications ->> :key)::boolean AS enabled FROM irl.user_preferences WHERE user_id = :u",
                Db.p("key", key, "u", userId), (rs, i) -> { boolean v = rs.getBoolean("enabled"); return rs.wasNull() ? null : v; }).orElse(null);
        return value == null || value;
    }

    private void afterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { submit(action); }
            });
        } else {
            submit(action);
        }
    }

    private void submit(Runnable action) {
        try {
            executor.execute(action);
        } catch (RejectedExecutionException e) {
            log.warn("Push queue is full; a push was dropped");
        }
    }

    private void deliver(UUID userId, String title, String body, TargetRef target, String type) {
        try {
            List<String> tokens = db.column("SELECT token FROM irl.push_tokens WHERE user_id = :u AND disabled_at IS NULL", Db.p("u", userId), String.class);
            if (tokens.isEmpty()) return;
            Map<String, String> data = new HashMap<>();
            data.put("type", type);
            if (target != null) {
                data.put("kind", target.kind());
                if (target.id() != null) data.put("id", target.id().toString());
                if (target.citySlug() != null) data.put("citySlug", target.citySlug());
                if (target.slug() != null) data.put("slug", target.slug());
                if (target.username() != null) data.put("username", target.username());
            }
            var invalid = push.send(tokens, new PushSender.Message(title, body, data));
            for (String token : invalid) db.update("UPDATE irl.push_tokens SET disabled_at = now() WHERE token = :t", Db.p("t", token));
        } catch (RuntimeException e) {
            log.warn("Push delivery failed: {}", e.getClass().getSimpleName());
        }
    }

    @PreDestroy
    void close() {
        executor.shutdownNow();
    }
}
