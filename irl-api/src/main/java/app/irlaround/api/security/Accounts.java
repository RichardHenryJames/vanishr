package app.irlaround.api.security;

import java.time.Clock;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import org.springframework.stereotype.Component;

/** Account status and role, cached briefly so every authenticated request does not need a query. */
@Component
public class Accounts {
    private static final long CACHE_MILLIS = 20_000;
    private final Db db;
    private final Clock clock;
    private final ConcurrentHashMap<UUID, Entry> cache = new ConcurrentHashMap<>();

    private record Entry(String status, String role, long expires) { }

    public Accounts(Db db, Clock clock) {
        this.db = db;
        this.clock = clock;
    }

    public boolean isActive(UUID userId) {
        return "active".equals(load(userId).status());
    }

    public String role(UUID userId) {
        return load(userId).role();
    }

    public boolean isStaff(UUID userId) {
        if (userId == null) return false;
        String role = role(userId);
        return "admin".equals(role) || "moderator".equals(role);
    }

    public void requireStaff(UUID userId) {
        if (!isStaff(userId)) throw ApiException.forbidden();
    }

    public void requireAdmin(UUID userId) {
        if (!"admin".equals(role(userId))) throw ApiException.forbidden();
    }

    public void invalidate(UUID userId) {
        cache.remove(userId);
    }

    private Entry load(UUID userId) {
        long now = clock.millis();
        Entry cached = cache.get(userId);
        if (cached != null && cached.expires() > now) return cached;
        if (cache.size() > 20_000) cache.clear();
        Entry entry = db.one("SELECT status, role FROM irl.users WHERE id = :id", Db.p("id", userId),
                        (rs, i) -> new Entry(rs.getString("status"), rs.getString("role"), now + CACHE_MILLIS))
                .orElse(new Entry("deleted", "user", now + CACHE_MILLIS));
        cache.put(userId, entry);
        return entry;
    }
}
