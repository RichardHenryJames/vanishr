package app.irlaround.api.jobs;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * The schedule of the housekeeping jobs. Switch off with irl.jobs.enabled=false (for example on a second instance); leaving it on
 * everywhere is safe because every job is idempotent and claims rows with SKIP LOCKED.
 */
@Component
@ConditionalOnProperty(prefix = "irl.jobs", name = "enabled", havingValue = "true", matchIfMissing = true)
public class JobSchedules {
    private final JobRunner runner;
    private final RetentionJobs retention;

    public JobSchedules(JobRunner runner, RetentionJobs retention) {
        this.runner = runner;
        this.retention = retention;
    }

    /** 02:10 UTC (07:40 in India): roll yesterday's analytics up, delete raw rows past the retention window, remove old anonymised accounts. */
    @Scheduled(cron = "0 10 2 * * *", zone = "UTC")
    void nightly() {
        runner.run("analytics-retention", retention::purgeAnalytics);
        runner.run("accounts-purge", retention::deleteAnonymisedAccounts);
    }

    /** Hourly, at minute 20: expired email codes, refresh-token families, idempotency keys, old notifications. */
    @Scheduled(cron = "0 20 * * * *", zone = "UTC")
    void hourly() {
        runner.run("expiry-purge", retention::purgeExpired);
    }
}
