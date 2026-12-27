package app.vanishr.relay;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static app.vanishr.relay.RelayTypes.Actor;

/**
 * Random chat between adults: whoever is searching at the same moment is paired, with shared interests preferred. The relay
 * only pairs accounts; messages are end-to-end encrypted like any other chat. Either side can end a pairing, and only when
 * both keep it do they become friends.
 */
@Service
public class RandomChat {
    public record Search(@NotNull @Size(min = 2, max = 24) String nickname, @Min(0) @Max(4294967295L) long interests, boolean adult) { }

    /** {@code status} is idle, waiting, matched, ended or friends. */
    public record State(String status, UUID sessionId, UUID userId, String nickname, long interests, int sharedInterests,
                        boolean peerReady, boolean kept, boolean peerKept) {
        static State of(String status) { return new State(status, null, null, null, 0, 0, false, false, false); }
    }

    private record Waiting(String nickname, long interests) { }
    private record Candidate(UUID userId, String nickname, long interests) { }
    private record Session(UUID id, UUID firstId, UUID secondId, String firstNickname, String secondNickname,
                           long firstInterests, long secondInterests, boolean firstReady, boolean secondReady,
                           boolean firstKeeps, boolean secondKeeps, boolean ended) { }

    private static final String COLUMNS = "id, first_id, second_id, first_nickname, second_nickname, first_interests, "
            + "second_interests, first_ready, second_ready, first_keeps, second_keeps, ended_at IS NOT NULL";
    private static final RowMapper<Session> SESSION = (row, index) -> new Session(row.getObject(1, UUID.class),
            row.getObject(2, UUID.class), row.getObject(3, UUID.class), row.getString(4), row.getString(5), row.getLong(6),
            row.getLong(7), row.getBoolean(8), row.getBoolean(9), row.getBoolean(10), row.getBoolean(11), row.getBoolean(12));

    private final JdbcTemplate database;
    private final AccountDirectory accounts;
    private final RateLimiter rates;
    private final StringRedisTemplate redis;

    public RandomChat(JdbcTemplate database, AccountDirectory accounts, RateLimiter rates, StringRedisTemplate redis) {
        this.database = database; this.accounts = accounts; this.rates = rates; this.redis = redis;
    }

    /** Ends any pairing this person is in and starts looking for someone new. */
    @Transactional
    public State next(Actor actor, Search search) {
        if (!search.adult()) throw new ApiException(HttpStatus.FORBIDDEN, "adult_required");
        String nickname = NearbyPeople.cleanNickname(search.nickname());
        accounts.requireAvailable(actor.userId());
        if (Boolean.TRUE.equals(redis.hasKey("nearby-hidden:" + actor.userId()))) throw new ApiException(HttpStatus.FORBIDDEN, "nearby_hidden");
        rates.require("random-next:" + actor.userId(), 30, 600);
        database.update("UPDATE random_sessions SET ended_at = now() WHERE (first_id = ? OR second_id = ?) AND ended_at IS NULL",
                actor.userId(), actor.userId());
        database.update("""
                INSERT INTO random_waiting(user_id, nickname, interests) VALUES (?, ?, ?)
                ON CONFLICT (user_id) DO UPDATE SET nickname = EXCLUDED.nickname, interests = EXCLUDED.interests,
                    waiting_since = now(), seen_at = now()
                """, actor.userId(), nickname, search.interests());
        return pair(actor.userId(), new Waiting(nickname, search.interests()));
    }

    /** Asked every few seconds while searching; it also tries to pair, so two people who arrived at the same instant still meet. */
    @Transactional
    public State waiting(Actor actor) {
        rates.require("random-waiting:" + actor.userId(), 60, 60);
        // Locked, so that if someone else is pairing this person right now, this waits and then sees that pairing.
        List<Waiting> own = database.query("SELECT nickname, interests FROM random_waiting WHERE user_id = ? FOR UPDATE",
                (row, index) -> new Waiting(row.getString(1), row.getLong(2)), actor.userId());
        if (own.isEmpty()) return current(actor.userId()).map(session -> view(session, actor.userId())).orElse(State.of("idle"));
        database.update("UPDATE random_waiting SET seen_at = now() WHERE user_id = ?", actor.userId());
        return pair(actor.userId(), own.get(0));
    }

    @Transactional
    public void stop(Actor actor) { database.update("DELETE FROM random_waiting WHERE user_id = ?", actor.userId()); }

    @Transactional(readOnly = true)
    public State state(Actor actor, UUID sessionId) {
        rates.require("random-state:" + actor.userId(), 60, 60);
        return view(session(actor.userId(), sessionId), actor.userId());
    }

    /** The phone has saved the other person and can receive, so they may start writing. */
    @Transactional
    public State ready(Actor actor, UUID sessionId) {
        Session session = session(actor.userId(), sessionId);
        database.update("UPDATE random_sessions SET " + (session.firstId().equals(actor.userId()) ? "first_ready" : "second_ready")
                + " = TRUE WHERE id = ?", sessionId);
        return view(session(actor.userId(), sessionId), actor.userId());
    }

    @Transactional
    public State keep(Actor actor, UUID sessionId) {
        Session session = session(actor.userId(), sessionId);
        String column = session.firstId().equals(actor.userId()) ? "first_keeps" : "second_keeps";
        // The update locks the row, so of two people keeping at once the second one sees both.
        boolean friends = database.query("UPDATE random_sessions SET " + column + " = TRUE WHERE id = ? AND ended_at IS NULL "
                + "RETURNING first_keeps AND second_keeps", (row, index) -> row.getBoolean(1), sessionId).stream().anyMatch(Boolean::booleanValue);
        if (friends) {
            database.update("UPDATE random_sessions SET ended_at = now() WHERE id = ?", sessionId);
            database.update("""
                    INSERT INTO nearby_matches(low_id, high_id, low_nickname, high_nickname)
                    SELECT LEAST(first_id, second_id), GREATEST(first_id, second_id),
                           CASE WHEN first_id < second_id THEN first_nickname ELSE second_nickname END,
                           CASE WHEN first_id < second_id THEN second_nickname ELSE first_nickname END
                    FROM random_sessions WHERE id = ?
                    ON CONFLICT DO NOTHING
                    """, sessionId);
        }
        return view(session(actor.userId(), sessionId), actor.userId());
    }

    @Transactional
    public void end(Actor actor, UUID sessionId) {
        session(actor.userId(), sessionId);
        database.update("UPDATE random_sessions SET ended_at = now() WHERE id = ? AND ended_at IS NULL", sessionId);
    }

    private State pair(UUID userId, Waiting me) {
        List<Candidate> found = database.query("""
                SELECT w.user_id, w.nickname, w.interests FROM random_waiting w
                JOIN accounts a ON a.id = w.user_id AND a.deletion_state = 'ACTIVE'
                WHERE w.user_id <> ? AND w.seen_at > now() - interval '15 seconds'
                  AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = w.user_id) OR (b.blocker_id = w.user_id AND b.blocked_id = ?))
                  AND NOT EXISTS (SELECT 1 FROM nearby_matches m WHERE m.low_id = LEAST(w.user_id, ?::uuid) AND m.high_id = GREATEST(w.user_id, ?::uuid))
                  AND NOT EXISTS (SELECT 1 FROM random_sessions s WHERE s.created_at > now() - interval '2 minutes'
                        AND ((s.first_id = ? AND s.second_id = w.user_id) OR (s.first_id = w.user_id AND s.second_id = ?)))
                ORDER BY length(replace((w.interests & ?)::bit(64)::text, '0', '')) DESC, w.waiting_since
                LIMIT 1 FOR UPDATE OF w SKIP LOCKED
                """, (row, index) -> new Candidate(row.getObject(1, UUID.class), row.getString(2), row.getLong(3)),
                userId, userId, userId, userId, userId, userId, userId, me.interests());
        if (found.isEmpty()) return State.of("waiting");
        Candidate other = found.get(0);
        database.update("DELETE FROM random_waiting WHERE user_id IN (?, ?)", userId, other.userId());
        UUID id = UUID.randomUUID();
        database.update("""
                INSERT INTO random_sessions(id, first_id, second_id, first_nickname, second_nickname, first_interests, second_interests)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, id, other.userId(), userId, other.nickname(), me.nickname(), other.interests(), me.interests());
        return view(session(userId, id), userId);
    }

    private Optional<Session> current(UUID userId) {
        return database.query("SELECT " + COLUMNS + " FROM random_sessions WHERE (first_id = ? OR second_id = ?) AND ended_at IS NULL "
                + "AND created_at > now() - interval '24 hours' ORDER BY created_at DESC LIMIT 1", SESSION, userId, userId).stream().findFirst();
    }

    private Session session(UUID userId, UUID sessionId) {
        return database.query("SELECT " + COLUMNS + " FROM random_sessions WHERE id = ? AND (first_id = ? OR second_id = ?)",
                        SESSION, sessionId, userId, userId).stream().findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "not_found"));
    }

    private static State view(Session session, UUID userId) {
        boolean first = session.firstId().equals(userId);
        long mine = first ? session.firstInterests() : session.secondInterests();
        long theirs = first ? session.secondInterests() : session.firstInterests();
        String status = session.firstKeeps() && session.secondKeeps() ? "friends" : session.ended() ? "ended" : "matched";
        return new State(status, session.id(), first ? session.secondId() : session.firstId(),
                first ? session.secondNickname() : session.firstNickname(), theirs, Long.bitCount(mine & theirs),
                first ? session.secondReady() : session.firstReady(), first ? session.firstKeeps() : session.secondKeeps(),
                first ? session.secondKeeps() : session.firstKeeps());
    }

    @Scheduled(fixedDelay = 60_000)
    public void purge() {
        database.update("DELETE FROM random_waiting WHERE seen_at < now() - interval '1 minute'");
        database.update("DELETE FROM random_sessions WHERE created_at < now() - interval '24 hours'");
    }
}
