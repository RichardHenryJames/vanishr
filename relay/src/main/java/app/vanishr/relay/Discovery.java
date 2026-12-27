package app.vanishr.relay;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Optional;
import java.util.UUID;

/**
 * People met through Nearby or random chat know each other by nickname. The other account id is needed to send an
 * end-to-end encrypted message, so the username and display name behind it are masked by an alias, until the other side
 * looks the account up by its real username.
 */
@Component
public class Discovery {
    private final JdbcTemplate database;
    private final StringRedisTemplate redis;

    public Discovery(JdbcTemplate database, StringRedisTemplate redis) { this.database = database; this.redis = redis; }

    static String alias(UUID userId) { return AccountDirectory.ALIAS_PREFIX + userId.toString().replace("-", "").substring(0, 12); }

    /** The viewer typed the target's real username, so the target's profile is not masked for them. */
    public void lookedUp(UUID viewer, UUID target) { redis.opsForValue().set(key(viewer, target), "1", Duration.ofDays(1)); }

    public AccountDirectory.Profile view(UUID viewer, AccountDirectory.Profile profile) {
        return nickname(viewer, profile.userId())
                .map(name -> new AccountDirectory.Profile(profile.userId(), alias(profile.userId()), name, true))
                .orElse(profile);
    }

    /** The account behind an alias, only among people the viewer has been paired or matched with. */
    public Optional<UUID> resolve(UUID viewer, String alias) {
        return database.query("""
                SELECT other FROM (
                    SELECT CASE WHEN first_id = ? THEN second_id ELSE first_id END AS other
                        FROM random_sessions WHERE first_id = ? OR second_id = ?
                    UNION SELECT CASE WHEN low_id = ? THEN high_id ELSE low_id END
                        FROM nearby_matches WHERE low_id = ? OR high_id = ?
                ) people WHERE 'irl--' || substr(replace(other::text, '-', ''), 1, 12) = ? LIMIT 1
                """, (row, index) -> row.getObject(1, UUID.class), viewer, viewer, viewer, viewer, viewer, viewer, alias)
                .stream().findFirst();
    }

    private Optional<String> nickname(UUID viewer, UUID target) {
        if (viewer.equals(target) || Boolean.TRUE.equals(redis.hasKey(key(viewer, target)))) return Optional.empty();
        return database.query("""
                SELECT nickname FROM (
                    SELECT CASE WHEN first_id = ? THEN first_nickname ELSE second_nickname END AS nickname, 1 AS source, created_at
                        FROM random_sessions WHERE (first_id = ? AND second_id = ?) OR (first_id = ? AND second_id = ?)
                    UNION ALL
                    SELECT CASE WHEN low_id = ? THEN low_nickname ELSE high_nickname END, 2, created_at
                        FROM nearby_matches WHERE low_id = LEAST(?::uuid, ?::uuid) AND high_id = GREATEST(?::uuid, ?::uuid)
                    UNION ALL
                    SELECT nickname, 3, updated_at FROM nearby_profiles WHERE user_id = ? AND visible_until > now()
                ) known WHERE nickname IS NOT NULL ORDER BY source, created_at DESC LIMIT 1
                """, (row, index) -> row.getString(1),
                target, viewer, target, target, viewer, target, viewer, target, viewer, target, target)
                .stream().findFirst();
    }

    private static String key(UUID viewer, UUID target) { return "known:" + viewer + ":" + target; }
}
