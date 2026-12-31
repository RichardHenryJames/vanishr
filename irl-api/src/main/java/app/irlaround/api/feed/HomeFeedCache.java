package app.irlaround.api.feed;

import java.time.Clock;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;
import app.irlaround.api.model.Dtos.HomeFeed;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * A small in-process cache of the anonymous home feed without coordinates, keyed by city, language and requested variant. Entries live
 * {@code irl.home-cache-seconds} (default 60, 0 turns it off), and concurrent requests for a missing entry compute it once
 * (single-flight). {@link #invalidate} drops everything, including computations under way. Never used for signed-in or location requests.
 */
@Component
public class HomeFeedCache {
    /** Variant in the key of requests that did not name one. */
    static final int DEFAULT_VARIANT = -1;
    private static final long WAIT_SECONDS = 15;

    private record Key(String city, String lang, int variant) { }

    private static final class Load {
        final long generation;
        final CompletableFuture<HomeFeed> result = new CompletableFuture<>();
        volatile long expiresAt = Long.MAX_VALUE; // while loading

        Load(long generation) {
            this.generation = generation;
        }
    }

    private final ConcurrentHashMap<Key, Load> loads = new ConcurrentHashMap<>();
    private final AtomicLong generation = new AtomicLong();
    private final Clock clock;
    private final long ttlMillis;

    public HomeFeedCache(Clock clock, @Value("${irl.home-cache-seconds:60}") long seconds) {
        this.clock = clock;
        this.ttlMillis = Math.max(0, seconds) * 1000;
    }

    public HomeFeed get(String city, String lang, int variant, Supplier<HomeFeed> loader) {
        if (ttlMillis == 0) return loader.get();
        Key key = new Key(city, lang, variant);
        long current = generation.get();
        long now = clock.millis();
        Load mine = new Load(current);
        Load load = loads.compute(key, (k, old) -> old != null && old.generation == current && now < old.expiresAt ? old : mine);
        if (load != mine) return await(load, loader);
        try {
            HomeFeed feed = loader.get();
            mine.expiresAt = now + ttlMillis;
            mine.result.complete(feed);
            long after = clock.millis();
            loads.values().removeIf(l -> l.expiresAt <= after); // at most cities x languages x 17 entries
            return feed;
        } catch (RuntimeException | Error e) {
            loads.remove(key, mine);
            mine.result.completeExceptionally(e);
            throw e;
        }
    }

    public void invalidate() {
        generation.incrementAndGet();
        loads.clear();
    }

    private static HomeFeed await(Load load, Supplier<HomeFeed> loader) {
        try {
            return load.result.get(WAIT_SECONDS, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof RuntimeException cause) throw cause;
            throw new IllegalStateException("The home feed could not be built");
        } catch (TimeoutException e) {
            return loader.get();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting for the home feed");
        }
    }
}
