package app.irlaround.api.common;

import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Component;

/**
 * Safe retries for create endpoints. With an Idempotency-Key header the first response is stored and replayed;
 * without one, {@link #guard} rejects an identical create by the same user within 60 seconds.
 */
@Component
public class Idempotency {
    private static final Duration GUARD_WINDOW = Duration.ofSeconds(60);
    private final Db db;
    private final ObjectMapper json;
    private final Clock clock;
    private final Map<String, Long> recent = new ConcurrentHashMap<>();

    public Idempotency(Db db, ObjectMapper json, Clock clock) {
        this.db = db;
        this.json = json;
        this.clock = clock;
    }

    /** Runs {@code action} once per (user, key). A repeat returns the stored response; a concurrent repeat gets 409. */
    public <T> T run(UUID user, String endpoint, String key, Class<T> type, Supplier<T> action) {
        if (key == null || key.isBlank()) return action.get();
        if (key.length() < 8 || key.length() > 80) throw ApiException.invalid("Idempotency-Key", "The idempotency key must be 8 to 80 characters.");
        try {
            db.update("INSERT INTO irl.idempotency_keys (user_id, key, endpoint, status) VALUES (:u, :k, :e, 0)",
                    Db.p("u", user, "k", key, "e", endpoint));
        } catch (DuplicateKeyException e) {
            var stored = db.one("SELECT status, response::text AS response FROM irl.idempotency_keys WHERE user_id = :u AND key = :k",
                    Db.p("u", user, "k", key), (rs, i) -> new String[]{rs.getString("status"), rs.getString("response")});
            if (stored.isPresent() && !"0".equals(stored.get()[0]) && stored.get()[1] != null) {
                try {
                    return json.readValue(stored.get()[1], type);
                } catch (JsonProcessingException ignored) {
                    throw ApiException.conflict("That request was already handled.");
                }
            }
            throw ApiException.conflict("That request is already in progress.");
        }
        try {
            T result = action.get();
            db.update("UPDATE irl.idempotency_keys SET status = 200, response = cast(:r AS jsonb) WHERE user_id = :u AND key = :k",
                    Db.p("r", json.writeValueAsString(result), "u", user, "k", key));
            return result;
        } catch (RuntimeException e) {
            db.update("DELETE FROM irl.idempotency_keys WHERE user_id = :u AND key = :k", Db.p("u", user, "k", key));
            throw e;
        } catch (JsonProcessingException e) {
            db.update("DELETE FROM irl.idempotency_keys WHERE user_id = :u AND key = :k", Db.p("u", user, "k", key));
            throw new IllegalStateException("Response could not be stored");
        }
    }

    /** Throws 409 duplicate when the same user submitted the same fingerprint within the last minute. */
    public void guard(UUID user, String endpoint, String fingerprint) {
        long now = clock.millis();
        if (recent.size() > 20_000) recent.values().removeIf(t -> now - t > GUARD_WINDOW.toMillis());
        String id = user + "|" + endpoint + "|" + java.util.HexFormat.of().formatHex(
                app.irlaround.api.security.Tokens.sha256(fingerprint)).substring(0, 24);
        Long previous = recent.put(id, now);
        if (previous != null && now - previous < GUARD_WINDOW.toMillis())
            throw ApiException.duplicate("You just submitted this. Check your list before trying again.");
    }

    /** Called by the hourly job. */
    public int purge() {
        return db.update("DELETE FROM irl.idempotency_keys WHERE created_at < now() - interval '24 hours'", Db.p());
    }
}
