package app.irlaround.api.auth;

import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.security.Tokens;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * One-time email codes: 6 digits, valid 10 minutes, 5 wrong attempts per code. Only an HMAC of "email:code" is stored.
 * Only the latest code of an address is live. Failed attempts are committed in their own transaction so a caller that then
 * answers with an error cannot roll the counter back.
 */
@Component
public class EmailOtps {
    static final int MAX_ATTEMPTS = 5;
    static final int TTL_MINUTES = 10;

    private final Db db;
    private final Tokens tokens;
    private final Clock clock;
    private final TransactionTemplate transaction;

    public EmailOtps(Db db, Tokens tokens, Clock clock, PlatformTransactionManager transactions) {
        this.db = db;
        this.tokens = tokens;
        this.clock = clock;
        this.transaction = new TransactionTemplate(transactions);
    }

    /** Replaces any live code of the address with a new one and returns the code to send. */
    public String issue(String email) {
        String code = String.format("%06d", Text.randomInt(1_000_000));
        Instant now = clock.instant();
        transaction.executeWithoutResult(status -> {
            db.update("UPDATE irl.email_otps SET consumed_at = :now WHERE email = CAST(:e AS citext) AND consumed_at IS NULL",
                    Db.p("e", email, "now", now));
            db.update("INSERT INTO irl.email_otps (email, code_hash, created_at, expires_at) VALUES (CAST(:e AS citext), :h, :now, :exp)",
                    Db.p("e", email, "h", tokens.hmac(email + ":" + code), "now", now, "exp", now.plusSeconds(TTL_MINUTES * 60L)));
        });
        return code;
    }

    /**
     * Checks a code without consuming it. A wrong code counts as an attempt; the fifth wrong attempt kills the code.
     *
     * @return the id of the live code when it matches, or null (wrong, expired, used up or never issued: callers must not tell which)
     */
    public UUID check(String email, String code) {
        Instant now = clock.instant();
        return transaction.execute(status -> {
            var live = db.one("SELECT id, code_hash, attempts FROM irl.email_otps WHERE email = CAST(:e AS citext) AND consumed_at IS NULL "
                            + "AND expires_at > :now ORDER BY created_at DESC LIMIT 1 FOR UPDATE", Db.p("e", email, "now", now),
                    (rs, i) -> new Live(Db.uuid(rs, "id"), rs.getBytes("code_hash"), rs.getInt("attempts")));
            if (live.isEmpty() || live.get().attempts() >= MAX_ATTEMPTS) return null;
            boolean match = MessageDigest.isEqual(live.get().hash(), tokens.hmac(email + ":" + code));
            if (match) return live.get().id();
            int attempts = live.get().attempts() + 1;
            db.update("UPDATE irl.email_otps SET attempts = :a, consumed_at = CASE WHEN :a >= :max THEN :now ELSE NULL END WHERE id = :id",
                    Db.p("a", attempts, "max", MAX_ATTEMPTS, "now", now, "id", live.get().id()));
            return null;
        });
    }

    /** Marks a checked code as used. False when someone else used it first. Call inside the sign-in transaction. */
    public boolean consume(UUID id) {
        return db.update("UPDATE irl.email_otps SET consumed_at = :now WHERE id = :id AND consumed_at IS NULL AND expires_at > :now",
                Db.p("id", id, "now", clock.instant())) == 1;
    }

    private record Live(UUID id, byte[] hash, int attempts) { }
}
