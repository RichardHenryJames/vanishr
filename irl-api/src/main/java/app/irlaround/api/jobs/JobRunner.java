package app.irlaround.api.jobs;

import java.util.Map;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** Runs a job body, logs what it did as counts only (never ids, names or messages), and turns any failure into a log line. */
@Component
public class JobRunner {
    private static final Logger log = LoggerFactory.getLogger("irl.jobs");

    /** @return the counts the job reported, or an empty map when it failed */
    public Map<String, Long> run(String name, Supplier<Map<String, Long>> job) {
        long started = System.nanoTime();
        try {
            Map<String, Long> counts = job.get();
            log.info("Job {} finished in {} ms: {}", name, (System.nanoTime() - started) / 1_000_000, counts);
            return counts;
        } catch (RuntimeException e) {
            log.warn("Job {} failed: {}", name, e.getClass().getSimpleName());
            return Map.of();
        }
    }
}
