package app.vanishr.relay;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

import static app.vanishr.relay.RelayTypes.Actor;

/**
 * Opt-in discovery of nearby adults. The phone sends only the index of a grid cell about 5.5 km across, never coordinates;
 * people are shown with a rounded distance between cell centres, a fixed list of interests and "up for" activities, and a
 * short nickname. Two people can talk only after both have said hi, and the client enforces that by saving a contact only
 * from a match.
 */
@Service
public class NearbyPeople {
    public static final double CELL_DEGREES = 0.05;
    static final double CELL_KM = CELL_DEGREES * 111.2;
    static final int[] DISTANCE_BUCKETS = {10, 25, 50, 100};
    static final int MAX_PEOPLE = 40;
    private static final int REPORTS_TO_HIDE = 3;
    private static final int CANDIDATES = 240;
    private static final int PENDING_WAVES = 100;
    private static final Pattern NICKNAME = Pattern.compile("^[\\p{L}\\p{M}\\p{N}][\\p{L}\\p{M}\\p{N} ._'-]{0,22}[\\p{L}\\p{M}\\p{N}]$");
    private static final List<String> CONTACT_HINTS = List.of("http", "www", ".com", ".in", ".net", ".org", "whatsapp", "telegram", "insta", "snap", "t.me");

    public record Update(@Min(0) @Max(7200) int cellX, @Min(0) @Max(3600) int cellY,
                         @NotNull @Size(min = 2, max = 24) String nickname,
                         @Min(0) @Max(4294967295L) long interests,
                         @Min(0) @Max(15) Integer activity, @Min(0) @Max(360) int activityMinutes,
                         boolean adult) { }

    public record Mine(String nickname, long interests, Integer activity, long activityUntil, long visibleUntil) { }

    public record Person(UUID userId, String nickname, long interests, int sharedInterests, Integer activity,
                         int distanceKm, long activeAt, boolean waved) { }

    public record Incoming(UUID userId, String nickname, long interests, int sharedInterests, Integer activity,
                           int distanceKm, long createdAt) { }

    public record Match(UUID userId, long createdAt) { }

    public record Inbox(List<Incoming> incoming, List<Match> matches, int outgoing) { }

    public record WaveResult(boolean matched) { }

    private record Cell(int x, int y) { }

    private final JdbcTemplate database;
    private final AccountDirectory accounts;
    private final RateLimiter rates;
    private final StringRedisTemplate redis;

    public NearbyPeople(JdbcTemplate database, AccountDirectory accounts, RateLimiter rates, StringRedisTemplate redis) {
        this.database = database; this.accounts = accounts; this.rates = rates; this.redis = redis;
    }

    /** Three different accounts reporting one person in a day hides them from discovery for a week, pending review. */
    public void reported(UUID target, UUID reporter) {
        String key = "nearby-reporters:" + target;
        redis.opsForSet().add(key, reporter.toString());
        redis.expire(key, Duration.ofDays(1));
        Long count = redis.opsForSet().size(key);
        if (count != null && count >= REPORTS_TO_HIDE) {
            redis.opsForValue().set("nearby-hidden:" + target, "1", Duration.ofDays(7));
            database.update("UPDATE nearby_profiles SET visible_until = now() - interval '1 second' WHERE user_id = ?", target);
            database.update("DELETE FROM random_waiting WHERE user_id = ?", target);
            database.update("UPDATE random_sessions SET ended_at = now() WHERE (first_id = ? OR second_id = ?) AND ended_at IS NULL", target, target);
        }
    }

    static String cleanNickname(String value) {
        String text = Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFC).strip().replaceAll("\\s+", " ");
        String lower = text.toLowerCase(Locale.ROOT);
        long digits = text.codePoints().filter(Character::isDigit).count();
        if (text.length() < 2 || text.length() > 24 || !NICKNAME.matcher(text).matches() || digits > 4
                || CONTACT_HINTS.stream().anyMatch(lower::contains)) throw new ApiException(HttpStatus.BAD_REQUEST, "invalid_request");
        return text;
    }

    /** The rounded distance between two cell centres: 0 for the same cell, then 10, 25, 50 or 100 km, or -1 when further than that. */
    static int distanceKm(int ax, int ay, int bx, int by) {
        if (ax == bx && ay == by) return 0;
        double latitude = (ay + by) / 2.0 * CELL_DEGREES - 90 + CELL_DEGREES / 2;
        double north = (ay - by) * CELL_KM;
        double east = (ax - bx) * CELL_KM * Math.max(0.2, Math.cos(Math.toRadians(latitude)));
        double distance = Math.hypot(north, east);
        for (int bucket : DISTANCE_BUCKETS) if (distance <= bucket) return bucket;
        return -1;
    }

    private static int shared(long first, long second) { return Long.bitCount(first & second); }

    private Optional<Cell> cellOf(UUID userId) {
        return database.query("SELECT cell_x, cell_y FROM nearby_profiles WHERE user_id = ? AND visible_until > now()",
                (row, index) -> new Cell(row.getInt(1), row.getInt(2)), userId).stream().findFirst();
    }

    private Cell requireVisible(UUID userId) {
        return cellOf(userId).orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "nearby_off"));
    }

    @Transactional
    public Mine put(Actor actor, Update update) {
        if (!update.adult()) throw new ApiException(HttpStatus.FORBIDDEN, "adult_required");
        String nickname = cleanNickname(update.nickname());
        if ((update.activity() == null) != (update.activityMinutes() == 0)
                || update.activity() != null && (update.activityMinutes() < 15 || update.activityMinutes() > 360))
            throw new ApiException(HttpStatus.BAD_REQUEST, "invalid_request");
        accounts.requireAvailable(actor.userId());
        if (Boolean.TRUE.equals(redis.hasKey("nearby-hidden:" + actor.userId()))) throw new ApiException(HttpStatus.FORBIDDEN, "nearby_hidden");
        rates.require("nearby-update:" + actor.userId(), 30, 3600);
        List<Cell> previous = database.query("SELECT cell_x, cell_y FROM nearby_profiles WHERE user_id = ? FOR UPDATE",
                (row, index) -> new Cell(row.getInt(1), row.getInt(2)), actor.userId());
        if (previous.isEmpty() || previous.get(0).x() != update.cellX() || previous.get(0).y() != update.cellY())
            rates.require("nearby-move:" + actor.userId(), 8, 86400);
        Integer activity = update.activity();
        database.update("""
                INSERT INTO nearby_profiles(user_id, cell_x, cell_y, nickname, interests, activity, activity_until, adult_confirmed_at, visible_until, updated_at)
                VALUES (?, ?, ?, ?, ?, ?::smallint, CASE WHEN ?::smallint IS NULL THEN NULL ELSE now() + make_interval(mins => ?) END, now(), now() + interval '12 hours', now())
                ON CONFLICT (user_id) DO UPDATE SET cell_x = EXCLUDED.cell_x, cell_y = EXCLUDED.cell_y, nickname = EXCLUDED.nickname,
                    interests = EXCLUDED.interests, activity = EXCLUDED.activity, activity_until = EXCLUDED.activity_until,
                    visible_until = EXCLUDED.visible_until, updated_at = now()
                """, actor.userId(), update.cellX(), update.cellY(), nickname, update.interests(), activity, activity, update.activityMinutes());
        return mine(actor.userId()).orElseThrow(() -> new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "service_unavailable"));
    }

    @Transactional(readOnly = true)
    public Optional<Mine> mine(UUID userId) {
        return database.query("""
                SELECT nickname, interests,
                       CASE WHEN activity_until > now() THEN activity ELSE NULL END,
                       CASE WHEN activity_until > now() THEN (extract(epoch FROM activity_until) * 1000)::bigint ELSE 0 END,
                       (extract(epoch FROM visible_until) * 1000)::bigint
                FROM nearby_profiles WHERE user_id = ? AND visible_until > now()
                """, (row, index) -> new Mine(row.getString(1), row.getLong(2), (Integer) row.getObject(3), row.getLong(4), row.getLong(5)), userId)
                .stream().findFirst();
    }

    @Transactional
    public void remove(UUID userId) {
        database.update("DELETE FROM nearby_profiles WHERE user_id = ?", userId);
        database.update("DELETE FROM nearby_waves WHERE from_id = ? OR to_id = ?", userId, userId);
    }

    @Transactional(readOnly = true)
    public List<Person> people(UUID userId, int radiusKm) {
        int radius = radiusKm <= 25 ? 25 : radiusKm <= 50 ? 50 : 100;
        rates.require("nearby-people:" + userId, 60, 3600);
        Cell me = requireVisible(userId);
        long mine = mine(userId).map(Mine::interests).orElse(0L);
        double latitude = me.y() * CELL_DEGREES - 90 + CELL_DEGREES / 2;
        int rows = (int) Math.ceil(radius / CELL_KM);
        int columns = (int) Math.ceil(radius / (CELL_KM * Math.max(0.2, Math.cos(Math.toRadians(latitude)))));
        List<Person> found = new ArrayList<>(database.query("""
                SELECT p.user_id, p.nickname, p.interests,
                       CASE WHEN p.activity_until > now() THEN p.activity ELSE NULL END,
                       (extract(epoch FROM p.updated_at) * 1000)::bigint, p.cell_x, p.cell_y,
                       EXISTS(SELECT 1 FROM nearby_waves w WHERE w.from_id = ? AND w.to_id = p.user_id)
                FROM nearby_profiles p JOIN accounts a ON a.id = p.user_id AND a.deletion_state = 'ACTIVE'
                WHERE p.cell_y BETWEEN ? AND ? AND p.cell_x BETWEEN ? AND ? AND p.visible_until > now() AND p.user_id <> ?
                  AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = p.user_id) OR (b.blocker_id = p.user_id AND b.blocked_id = ?))
                  AND NOT EXISTS (SELECT 1 FROM nearby_matches m WHERE m.low_id = LEAST(p.user_id, ?::uuid) AND m.high_id = GREATEST(p.user_id, ?::uuid))
                ORDER BY abs(p.cell_x - ?) + abs(p.cell_y - ?), p.updated_at DESC
                LIMIT ?
                """, (row, index) -> {
                    int distance = distanceKm(me.x(), me.y(), row.getInt(6), row.getInt(7));
                    long interests = row.getLong(3);
                    return distance < 0 || distance > radius ? null
                            : new Person(row.getObject(1, UUID.class), row.getString(2), interests, shared(mine, interests),
                                    (Integer) row.getObject(4), distance, row.getLong(5), row.getBoolean(8));
                }, userId, me.y() - rows, me.y() + rows, me.x() - columns, me.x() + columns, userId, userId, userId, userId, userId,
                me.x(), me.y(), CANDIDATES).stream().filter(java.util.Objects::nonNull).toList());
        found.sort(Comparator.comparing((Person person) -> person.activity() == null).thenComparing(Person::sharedInterests, Comparator.reverseOrder())
                .thenComparingInt(Person::distanceKm).thenComparing(Person::activeAt, Comparator.reverseOrder()));
        return found.size() > MAX_PEOPLE ? List.copyOf(found.subList(0, MAX_PEOPLE)) : found;
    }

    @Transactional
    public WaveResult wave(Actor actor, UUID target) {
        if (actor.userId().equals(target)) throw new ApiException(HttpStatus.BAD_REQUEST, "invalid_request");
        Cell me = requireVisible(actor.userId());
        Cell them = cellOf(target).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "not_found"));
        accounts.requireAvailable(target);
        if (accounts.blocked(actor.userId(), target) || distanceKm(me.x(), me.y(), them.x(), them.y()) < 0)
            throw new ApiException(HttpStatus.NOT_FOUND, "not_found");
        rates.require("nearby-wave:" + actor.userId(), 40, 86400);
        if (Boolean.TRUE.equals(database.queryForObject("SELECT EXISTS(SELECT 1 FROM nearby_matches WHERE low_id = LEAST(?::uuid, ?::uuid) AND high_id = GREATEST(?::uuid, ?::uuid))",
                Boolean.class, actor.userId(), target, actor.userId(), target))) return new WaveResult(true);
        boolean returned = Boolean.TRUE.equals(database.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM nearby_waves WHERE from_id = ? AND to_id = ? AND expires_at > now())", Boolean.class, target, actor.userId()));
        if (returned) {
            database.update("""
                    INSERT INTO nearby_matches(low_id, high_id, low_nickname, high_nickname)
                    SELECT low.user_id, high.user_id, low.nickname, high.nickname FROM nearby_profiles low, nearby_profiles high
                    WHERE low.user_id = LEAST(?::uuid, ?::uuid) AND high.user_id = GREATEST(?::uuid, ?::uuid)
                    ON CONFLICT DO NOTHING
                    """, actor.userId(), target, actor.userId(), target);
            database.update("DELETE FROM nearby_waves WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)", actor.userId(), target, target, actor.userId());
            return new WaveResult(true);
        }
        database.update("""
                INSERT INTO nearby_waves(from_id, to_id, expires_at) VALUES (?, ?, now() + interval '7 days')
                ON CONFLICT (from_id, to_id) DO UPDATE SET created_at = now(), expires_at = now() + interval '7 days'
                WHERE nearby_waves.expires_at < now()
                """, actor.userId(), target);
        database.update("""
                DELETE FROM nearby_waves WHERE to_id = ? AND from_id NOT IN (
                    SELECT from_id FROM nearby_waves WHERE to_id = ? ORDER BY created_at DESC LIMIT ?)
                """, target, target, PENDING_WAVES);
        return new WaveResult(false);
    }

    @Transactional(readOnly = true)
    public Inbox inbox(UUID userId) {
        Optional<Cell> me = cellOf(userId);
        long mine = mine(userId).map(Mine::interests).orElse(0L);
        List<Incoming> incoming = me.isEmpty() ? List.of() : database.query("""
                SELECT w.from_id, p.nickname, p.interests, CASE WHEN p.activity_until > now() THEN p.activity ELSE NULL END,
                       p.cell_x, p.cell_y, (extract(epoch FROM w.created_at) * 1000)::bigint
                FROM nearby_waves w
                JOIN nearby_profiles p ON p.user_id = w.from_id AND p.visible_until > now()
                JOIN accounts a ON a.id = w.from_id AND a.deletion_state = 'ACTIVE'
                WHERE w.to_id = ? AND w.expires_at > now()
                  AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = w.from_id) OR (b.blocker_id = w.from_id AND b.blocked_id = ?))
                ORDER BY w.created_at DESC LIMIT 50
                """, (row, index) -> {
                    int distance = distanceKm(me.get().x(), me.get().y(), row.getInt(5), row.getInt(6));
                    long interests = row.getLong(3);
                    return new Incoming(row.getObject(1, UUID.class), row.getString(2), interests, shared(mine, interests),
                            (Integer) row.getObject(4), distance < 0 ? 100 : distance, row.getLong(7));
                }, userId, userId, userId);
        List<Match> matches = database.query("""
                SELECT CASE WHEN m.low_id = ? THEN m.high_id ELSE m.low_id END AS other, (extract(epoch FROM m.created_at) * 1000)::bigint
                FROM nearby_matches m
                JOIN accounts a ON a.id = CASE WHEN m.low_id = ? THEN m.high_id ELSE m.low_id END AND a.deletion_state = 'ACTIVE'
                WHERE (m.low_id = ? OR m.high_id = ?)
                  AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = a.id) OR (b.blocker_id = a.id AND b.blocked_id = ?))
                ORDER BY m.created_at DESC LIMIT 100
                """, (row, index) -> new Match(row.getObject(1, UUID.class), row.getLong(2)), userId, userId, userId, userId, userId, userId);
        int outgoing = database.queryForObject("SELECT count(*) FROM nearby_waves WHERE from_id = ? AND expires_at > now()", Integer.class, userId);
        return new Inbox(incoming, matches, outgoing);
    }

    @Transactional
    public void dismiss(UUID userId, UUID from) {
        database.update("DELETE FROM nearby_waves WHERE from_id = ? AND to_id = ?", from, userId);
    }

    @Scheduled(fixedDelay = 300_000)
    public void purge() {
        database.update("DELETE FROM nearby_profiles WHERE visible_until < now()");
        database.update("DELETE FROM nearby_waves WHERE expires_at < now()");
    }
}
