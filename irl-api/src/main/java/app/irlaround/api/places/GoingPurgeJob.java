package app.irlaround.api.places;

import app.irlaround.api.common.Db;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Past "I'm going" entries stay for 90 days (visible to their owner under /v1/me/going?when=past) and are then deleted. The job
 * runs nightly and is safe on more than one instance: a delete of already deleted rows does nothing.
 */
@Component
public class GoingPurgeJob {
    /** 90 days of history plus one day of slack for time zones. */
    public static final int KEEP_DAYS = 91;
    private static final Logger log = LoggerFactory.getLogger(GoingPurgeJob.class);
    private final Db db;

    public GoingPurgeJob(Db db) {
        this.db = db;
    }

    @Scheduled(cron = "0 17 3 * * *")
    public int purge() {
        int removed = db.update("DELETE FROM irl.venue_visits WHERE visit_date < current_date - :keep", Db.p("keep", KEEP_DAYS));
        if (removed > 0) log.info("Purged {} past going entries", removed);
        return removed;
    }
}
