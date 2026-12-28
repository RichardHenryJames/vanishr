package app.irlaround.api.common;

import java.time.Clock;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * Fixed-window limits held in memory: the platform runs as a single instance next to the relay, and keeping these out of
 * the small non-evicting Redis protects the chat relay. Buckets are dropped once their window ends.
 */
@Component
public class RateLimits {
    private static final int MAX_BUCKETS = 50_000;
    private final ConcurrentHashMap<String, long[]> windows = new ConcurrentHashMap<>();
    private final Clock clock;

    public RateLimits(Clock clock) {
        this.clock = clock;
    }

    public void require(String bucket, int maximum, int seconds) {
        long now = clock.millis();
        if (windows.size() > MAX_BUCKETS) purge(now);
        long[] window = windows.compute(bucket, (key, current) -> {
            if (current == null || now >= current[0]) return new long[]{now + seconds * 1000L, 1};
            current[1]++;
            return current;
        });
        if (window[1] > maximum) throw ApiException.rateLimited(Math.max(1, (window[0] - now) / 1000));
    }

    public void purge(long now) {
        windows.values().removeIf(window -> now >= window[0]);
        if (windows.size() > MAX_BUCKETS) windows.clear();
    }

    public void reset() {
        windows.clear();
    }
}
