package app.irlaround.api.notifications;

import app.irlaround.api.common.Db;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Retention for the activity feed: notifications older than 90 days are deleted in batches. Also callable by the admin retention job. */
@Component
public class NotificationsMaintenance {
    private static final Logger log = LoggerFactory.getLogger(NotificationsMaintenance.class);
    static final int BATCH = 5000;

    private final Db db;
    private final boolean enabled;

    public NotificationsMaintenance(Db db, @Value("${irl.social.jobs.enabled:true}") boolean enabled) {
        this.db = db;
        this.enabled = enabled;
    }

    /** Deletes notifications older than 90 days and returns how many were removed. Safe to run on more than one instance. */
    public int purge() {
        int total = 0;
        int removed;
        do {
            removed = db.update("DELETE FROM irl.notifications WHERE id IN (SELECT id FROM irl.notifications "
                    + "WHERE created_at < now() - interval '90 days' LIMIT " + BATCH + ")", Db.p());
            total += removed;
        } while (removed == BATCH);
        return total;
    }

    @Scheduled(cron = "0 40 3 * * *")
    void nightly() {
        if (!enabled) return;
        try {
            int removed = purge();
            if (removed > 0) log.info("Purged {} old notifications", removed);
        } catch (RuntimeException e) {
            log.warn("Notification purge failed: {}", e.getClass().getSimpleName());
        }
    }
}
