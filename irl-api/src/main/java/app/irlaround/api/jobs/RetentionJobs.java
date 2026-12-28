package app.irlaround.api.jobs;

import java.lang.reflect.InvocationTargetException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.analytics.AnalyticsRollups;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Idempotency;
import org.springframework.context.ApplicationContext;
import org.springframework.stereotype.Service;

/**
 * Housekeeping. Every method returns counts, can be called directly (tests do), and is safe to run on several instances at once:
 * rows are claimed in small chunks with FOR UPDATE SKIP LOCKED, so two runs never fight over the same rows.
 */
@Service
public class RetentionJobs {
    public static final int CHUNK = 10_000;
    static final int ACTOR_DAYS_KEPT = 120;
    static final int ENTITY_DAYS_KEPT = 400;
    static final int ACCOUNT_GRACE_DAYS = 30;
    private static final int ACCOUNT_CHUNK = 500;

    private final Db db;
    private final IrlProperties properties;
    private final Clock clock;
    private final AnalyticsRollups rollups;
    private final Idempotency idempotency;
    private final ApplicationContext context;

    public RetentionJobs(Db db, IrlProperties properties, Clock clock, AnalyticsRollups rollups, Idempotency idempotency, ApplicationContext context) {
        this.db = db;
        this.properties = properties;
        this.clock = clock;
        this.rollups = rollups;
        this.idempotency = idempotency;
        this.context = context;
    }

    /** Rolls recent days up, then deletes raw events older than the retention window, 10,000 rows at a time. */
    public Map<String, Long> purgeAnalytics() {
        Map<String, Long> counts = new LinkedHashMap<>();
        counts.putAll(rollups.rollupRecent());
        var cutoff = clock.instant().minus(java.time.Duration.ofDays(Math.max(1, properties.analyticsRetentionDays())));
        long raw = 0, deleted;
        do {
            deleted = db.update("DELETE FROM irl.analytics_events WHERE id IN (SELECT id FROM irl.analytics_events WHERE occurred_at < :c ORDER BY occurred_at LIMIT "
                    + CHUNK + " FOR UPDATE SKIP LOCKED)", Db.p("c", cutoff));
            raw += deleted;
        } while (deleted == CHUNK);
        counts.put("rawDeleted", raw);
        LocalDate today = clock.instant().atZone(ZoneOffset.UTC).toLocalDate();
        counts.put("actorDaysDeleted", (long) db.update("DELETE FROM irl.analytics_actor_days WHERE day < :d", Db.p("d", java.sql.Date.valueOf(today.minusDays(ACTOR_DAYS_KEPT)))));
        counts.put("entityDaysDeleted", (long) db.update("DELETE FROM irl.analytics_entity_days WHERE day < :d", Db.p("d", java.sql.Date.valueOf(today.minusDays(ENTITY_DAYS_KEPT)))));
        return counts;
    }

    /** Expired email codes, refresh-token families that have fully expired, old idempotency keys and (when that module is present) old notifications. */
    public Map<String, Long> purgeExpired() {
        Map<String, Long> counts = new LinkedHashMap<>();
        counts.put("emailCodes", (long) db.update("DELETE FROM irl.email_otps WHERE id IN (SELECT id FROM irl.email_otps WHERE expires_at < now() ORDER BY expires_at "
                + "LIMIT " + CHUNK + " FOR UPDATE SKIP LOCKED)", Db.p()));
        counts.put("refreshTokens", (long) db.update("DELETE FROM irl.refresh_tokens WHERE id IN (SELECT t.id FROM irl.refresh_tokens t WHERE t.expires_at < now() "
                + "AND NOT EXISTS (SELECT 1 FROM irl.refresh_tokens live WHERE live.family_id = t.family_id AND live.expires_at >= now()) ORDER BY t.expires_at "
                + "LIMIT " + CHUNK + " FOR UPDATE OF t SKIP LOCKED)", Db.p()));
        counts.put("idempotencyKeys", (long) idempotency.purge());
        counts.put("notifications", notificationsPurge());
        return counts;
    }

    /**
     * Hard-deletes accounts that were anonymised more than 30 days ago. An anonymised account that still anchors something the
     * database would delete along with it (a comment, post or plan kept as anonymous content, an organizer it owns, or a report that
     * was acted on) stays as an empty "Deleted user" shell instead.
     */
    public Map<String, Long> deleteAnonymisedAccounts() {
        long total = 0, deleted;
        do {
            deleted = db.update("DELETE FROM irl.users WHERE id IN (SELECT u.id FROM irl.users u WHERE u.status = 'deleted' AND u.deleted_at < now() - interval '"
                    + ACCOUNT_GRACE_DAYS + " days' "
                    + "AND NOT EXISTS (SELECT 1 FROM irl.organizers o WHERE o.owner_id = u.id) "
                    + "AND NOT EXISTS (SELECT 1 FROM irl.reports r WHERE r.reporter_id = u.id AND r.status = 'actioned') "
                    + "AND NOT EXISTS (SELECT 1 FROM irl.event_comments c WHERE c.user_id = u.id) "
                    + "AND NOT EXISTS (SELECT 1 FROM irl.community_posts p WHERE p.author_id = u.id) "
                    + "AND NOT EXISTS (SELECT 1 FROM irl.squad_plans s WHERE s.creator_id = u.id) "
                    + "ORDER BY u.deleted_at LIMIT " + ACCOUNT_CHUNK + " FOR UPDATE OF u SKIP LOCKED)", Db.p());
            total += deleted;
        } while (deleted == ACCOUNT_CHUNK);
        return Map.of("accountsDeleted", total);
    }

    /** NotificationsMaintenance belongs to the social module; it is called by name so this module compiles and runs without it. */
    private long notificationsPurge() {
        try {
            Class<?> type = Class.forName("app.irlaround.api.notifications.NotificationsMaintenance");
            var bean = context.getBeanProvider(type).getIfAvailable();
            if (bean == null) return 0;
            Object result = type.getMethod("purge").invoke(bean);
            return result instanceof Number number ? number.longValue() : 0;
        } catch (ClassNotFoundException | NoSuchMethodException | IllegalAccessException e) {
            return 0;
        } catch (InvocationTargetException e) {
            throw new IllegalStateException(e.getCause() == null ? e : e.getCause());
        }
    }
}
