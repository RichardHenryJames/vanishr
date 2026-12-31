package app.irlaround.api.events;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.notify.NotificationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Event lifecycle jobs. Rows are claimed with FOR UPDATE SKIP LOCKED (and reminders through the reminder_log primary key), so the jobs are
 * safe on more than one instance and can be invoked directly from tests. Jobs log counts only and never throw into the scheduler.
 */
@Component
public class EventJobs {
    private static final Logger log = LoggerFactory.getLogger(EventJobs.class);
    private static final int BATCH = 500;

    private final Db db;
    private final NotificationService notifications;
    private final Clock clock;
    private final TransactionTemplate tx;

    public EventJobs(Db db, NotificationService notifications, Clock clock, PlatformTransactionManager txManager) {
        this.db = db;
        this.notifications = notifications;
        this.clock = clock;
        this.tx = new TransactionTemplate(txManager);
    }

    @Scheduled(initialDelayString = "PT3M", fixedDelayString = "PT15M")
    void scheduledCompletion() {
        try {
            int done = completeEnded(clock.instant());
            if (done > 0) log.info("Events marked completed: {}", done);
        } catch (RuntimeException e) {
            log.warn("Completing events failed: {}", e.getClass().getSimpleName());
        }
    }

    @Scheduled(initialDelayString = "PT2M", fixedDelayString = "PT1M")
    void scheduledReminders() {
        try {
            int sent = sendReminders(clock.instant());
            if (sent > 0) log.info("Event reminders sent: {}", sent);
        } catch (RuntimeException e) {
            log.warn("Sending event reminders failed: {}", e.getClass().getSimpleName());
        }
    }

    /** Published events whose end (or start + 6 h when there is no end) has passed become completed. Returns the number changed. */
    public int completeEnded(Instant now) {
        int total = 0;
        int changed;
        do {
            changed = tx.execute(status -> db.update("UPDATE irl.events SET status = 'completed', updated_at = now() WHERE id IN ("
                    + "SELECT id FROM irl.events WHERE status = 'published' AND starts_at < :now AND coalesce(ends_at, starts_at + interval '6 hours') < :now "
                    + "ORDER BY starts_at LIMIT " + BATCH + " FOR UPDATE SKIP LOCKED)", Db.p("now", now)));
            total += changed;
        } while (changed >= BATCH);
        return total;
    }

    /**
     * 24 hour reminders (going and interested) for events starting in more than two but at most 24 hours, and 2 hour reminders (going only)
     * for events starting within two hours. Each (user, event, kind) is sent once.
     */
    public int sendReminders(Instant now) {
        return remind(now, "day_before", now.plus(Duration.ofHours(2)), now.plus(Duration.ofHours(24)), List.of("going", "interested"))
                + remind(now, "two_hours", now, now.plus(Duration.ofHours(2)), List.of("going"));
    }

    private record Due(UUID user, UUID event, String locale, String title, String citySlug, String slug, String country, Instant startsAt, String zone, String place) { }

    private int remind(Instant now, String kind, Instant from, Instant to, List<String> statuses) {
        int sent = 0;
        int claimed;
        do {
            List<Due> due = tx.execute(status -> {
                List<Due> rows = db.list("WITH events_due AS (SELECT e.id FROM irl.events e WHERE e.status = 'published' AND e.starts_at > :from AND e.starts_at <= :to "
                                + "AND EXISTS (SELECT 1 FROM irl.event_attendees a0 WHERE a0.event_id = e.id AND a0.status IN (:statuses) AND NOT EXISTS "
                                + "(SELECT 1 FROM irl.reminder_log r0 WHERE r0.user_id = a0.user_id AND r0.event_id = a0.event_id AND r0.kind = :kind)) "
                                + "ORDER BY e.starts_at LIMIT 200 FOR UPDATE OF e SKIP LOCKED), "
                                + "claimed AS (INSERT INTO irl.reminder_log (user_id, event_id, kind) SELECT a.user_id, a.event_id, :kind FROM irl.event_attendees a "
                                + "JOIN events_due d ON d.id = a.event_id JOIN irl.users u ON u.id = a.user_id AND u.status = 'active' WHERE a.status IN (:statuses) "
                                + "ON CONFLICT DO NOTHING RETURNING user_id, event_id) "
                                + "SELECT c.user_id, c.event_id, u.locale, e.title, ci.slug AS city_slug, ci.country_code, e.slug, e.starts_at, e.timezone, coalesce(v.name, e.location_name) AS place "
                                + "FROM claimed c JOIN irl.users u ON u.id = c.user_id JOIN irl.events e ON e.id = c.event_id JOIN irl.cities ci ON ci.id = e.city_id "
                                + "LEFT JOIN irl.venues v ON v.id = e.venue_id",
                        Db.p("from", from, "to", to, "kind", kind, "statuses", statuses),
                        (rs, i) -> new Due(Db.uuid(rs, "user_id"), Db.uuid(rs, "event_id"), rs.getString("locale"), rs.getString("title"), rs.getString("city_slug"),
                                rs.getString("slug"), rs.getString("country_code"), Db.instant(rs, "starts_at"), rs.getString("timezone"), rs.getString("place")));
                for (Due d : rows) {
                    String lang = Words.lang(d.locale());
                    notifications.create(d.user(), "event_reminder", Words.reminderTitle(lang, kind, d.title()),
                            Words.reminderBody(lang, d.country(), d.startsAt(), d.zone(), d.place()), null,
                            new TargetRef("event", d.event(), d.citySlug(), d.slug(), null), "reminder:" + d.event() + ":" + kind);
                }
                return rows;
            });
            claimed = due == null ? 0 : due.size();
            sent += claimed;
        } while (claimed > 0 && sent < 20_000);
        return sent;
    }
}
