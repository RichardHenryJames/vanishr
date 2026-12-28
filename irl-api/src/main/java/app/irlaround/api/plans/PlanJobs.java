package app.irlaround.api.plans;

import java.time.Clock;
import app.irlaround.api.common.Idempotency;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Every minute: voting deadlines, 24 h / 2 h reminders and completion of finished plans. Each step claims its rows with
 * {@code FOR UPDATE SKIP LOCKED} and marks them in the same transaction, so a second instance does nothing twice.
 */
@Component
public class PlanJobs {
    private static final Logger log = LoggerFactory.getLogger(PlanJobs.class);

    private final PlanService plans;
    private final Clock clock;
    private final boolean enabled;

    public PlanJobs(PlanService plans, Clock clock, @Value("${irl.social.jobs.enabled:true}") boolean enabled) {
        this.plans = plans;
        this.clock = clock;
        this.enabled = enabled;
    }

    @Scheduled(fixedDelay = 60_000, initialDelay = 45_000)
    void everyMinute() {
        if (!enabled) return;
        try {
            plans.processDeadlines(clock.instant());
            plans.sendReminders(clock.instant());
            plans.completeEnded(clock.instant());
        } catch (RuntimeException e) {
            log.warn("Plan jobs failed: {}", e.getClass().getSimpleName());
        }
    }
}
