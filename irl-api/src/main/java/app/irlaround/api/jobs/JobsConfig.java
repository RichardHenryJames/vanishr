package app.irlaround.api.jobs;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.task.ThreadPoolTaskSchedulerCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Conventions for every scheduled job in the platform: a small shared pool (two threads, so a slow nightly job never blocks the
 * minute-by-minute ones), and an error handler that logs the exception class only, never a message that could carry data. A job
 * that throws is simply tried again at its next run; it can never stop the scheduler. See {@link JobRunner} for the logging rule.
 */
@Configuration
public class JobsConfig {
    private static final Logger log = LoggerFactory.getLogger("irl.jobs");

    @Bean
    ThreadPoolTaskSchedulerCustomizer irlJobsSchedulerCustomizer() {
        return scheduler -> {
            scheduler.setPoolSize(2);
            scheduler.setThreadNamePrefix("irl-jobs-");
            scheduler.setErrorHandler(error -> log.warn("A scheduled job failed: {}", error.getClass().getSimpleName()));
        };
    }
}
