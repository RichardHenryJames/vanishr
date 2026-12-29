package app.irlaround.api.auth;

import app.irlaround.api.common.Db;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Hourly cleanup of the tables the auth module owns: expired email codes and expired refresh tokens. Batches lock rows with
 * FOR UPDATE SKIP LOCKED so a second instance running the same job never blocks or double-deletes.
 */
@Component
public class AuthPurgeJob {
    private static final Logger log = LoggerFactory.getLogger(AuthPurgeJob.class);
    private static final int BATCH = 1000;
    private final Db db;

    public AuthPurgeJob(Db db) {
        this.db = db;
    }

    @Scheduled(initialDelayString = "PT10M", fixedDelayString = "PT1H")
    public void purge() {
        try {
            long codes = drain("DELETE FROM irl.email_otps WHERE id IN (SELECT id FROM irl.email_otps "
                    + "WHERE expires_at < now() - interval '1 day' ORDER BY expires_at LIMIT " + BATCH + " FOR UPDATE SKIP LOCKED)");
            long tokens = drain("DELETE FROM irl.refresh_tokens WHERE id IN (SELECT id FROM irl.refresh_tokens "
                    + "WHERE expires_at < now() - interval '1 day' ORDER BY expires_at LIMIT " + BATCH + " FOR UPDATE SKIP LOCKED)");
            if (codes + tokens > 0) log.info("Auth cleanup removed {} codes and {} refresh tokens", codes, tokens);
        } catch (RuntimeException e) {
            log.warn("Auth cleanup failed: {}", e.getClass().getSimpleName());
        }
    }

    private long drain(String sql) {
        long total = 0;
        int removed;
        do {
            removed = db.update(sql, Db.p());
            total += removed;
        } while (removed == BATCH);
        return total;
    }
}
