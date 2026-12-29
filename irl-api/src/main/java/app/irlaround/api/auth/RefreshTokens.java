package app.irlaround.api.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.security.Tokens;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Opaque refresh tokens: 32 random bytes, stored only as a SHA-256 hash, valid 60 days, rotated on every use inside a family.
 * Presenting a token that was already rotated means it leaked: the whole family is revoked.
 */
@Component
public class RefreshTokens {
    static final Duration TTL = Duration.ofDays(60);

    /** A freshly issued token. The raw value exists only here and in the response. */
    public record Issued(String token, UUID familyId) {
        @Override public String toString() { return "Issued[redacted]"; }
    }

    private enum Outcome { ROTATED, REUSED, INVALID }

    private record Rotation(Outcome outcome, UUID userId, Issued issued) { }

    private final Db db;
    private final Clock clock;
    private final TransactionTemplate transaction;

    public RefreshTokens(Db db, Clock clock, PlatformTransactionManager transactions) {
        this.db = db;
        this.clock = clock;
        this.transaction = new TransactionTemplate(transactions);
    }

    /** Starts a new family (a new sign-in). */
    public Issued start(UUID userId, String deviceLabel) {
        return insert(userId, UUID.randomUUID(), deviceLabel);
    }

    /** Result of a successful rotation. */
    public record Rotated(UUID userId, Issued issued) { }

    /** @throws ApiException 401 for unknown, expired, revoked or reused tokens (reuse also revokes the family) */
    public Rotated rotate(String presented) {
        byte[] hash = hash(presented);
        Rotation result = transaction.execute(status -> rotateInTransaction(hash));
        if (result == null || result.outcome() != Outcome.ROTATED) throw ApiException.unauthorized();
        return new Rotated(result.userId(), result.issued());
    }

    private Rotation rotateInTransaction(byte[] hash) {
        Instant now = clock.instant();
        var row = db.one("SELECT t.id, t.user_id, t.family_id, t.device_label, t.expires_at, t.rotated_at, t.revoked_at, u.status "
                        + "FROM irl.refresh_tokens t JOIN irl.users u ON u.id = t.user_id WHERE t.token_hash = :h FOR UPDATE OF t",
                Db.p("h", hash), (rs, i) -> new Row(Db.uuid(rs, "id"), Db.uuid(rs, "user_id"), Db.uuid(rs, "family_id"),
                        rs.getString("device_label"), Db.instant(rs, "expires_at"), Db.instant(rs, "rotated_at"),
                        Db.instant(rs, "revoked_at"), rs.getString("status")));
        if (row.isEmpty()) return new Rotation(Outcome.INVALID, null, null);
        Row token = row.get();
        if (token.revokedAt() != null || !token.expiresAt().isAfter(now)) return new Rotation(Outcome.INVALID, null, null);
        if (token.rotatedAt() != null) {
            revokeFamily(token.familyId());
            return new Rotation(Outcome.REUSED, null, null);
        }
        if (!"active".equals(token.status())) {
            revokeFamily(token.familyId());
            return new Rotation(Outcome.INVALID, null, null);
        }
        db.update("UPDATE irl.refresh_tokens SET rotated_at = :now WHERE id = :id", Db.p("now", now, "id", token.id()));
        return new Rotation(Outcome.ROTATED, token.userId(), insert(token.userId(), token.familyId(), token.deviceLabel()));
    }

    /** Revokes the family of a presented token. Unknown tokens are ignored so logout can be repeated. */
    public void revoke(String presented) {
        byte[] hash = hash(presented);
        transaction.executeWithoutResult(status -> db.one("SELECT family_id FROM irl.refresh_tokens WHERE token_hash = :h",
                Db.p("h", hash), (rs, i) -> Db.uuid(rs, "family_id")).ifPresent(this::revokeFamily));
    }

    public void revokeAll(UUID userId) {
        db.update("UPDATE irl.refresh_tokens SET revoked_at = now() WHERE user_id = :u AND revoked_at IS NULL", Db.p("u", userId));
    }

    private void revokeFamily(UUID familyId) {
        db.update("UPDATE irl.refresh_tokens SET revoked_at = :now WHERE family_id = :f AND revoked_at IS NULL",
                Db.p("now", clock.instant(), "f", familyId));
    }

    private Issued insert(UUID userId, UUID familyId, String deviceLabel) {
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(Text.bytes(32));
        Instant now = clock.instant();
        db.update("INSERT INTO irl.refresh_tokens (user_id, family_id, token_hash, device_label, created_at, expires_at) "
                        + "VALUES (:u, :f, :h, :label, :now, :exp)",
                Db.p("u", userId, "f", familyId, "h", hash(token), "label", deviceLabel, "now", now, "exp", now.plus(TTL)));
        return new Issued(token, familyId);
    }

    private static byte[] hash(String token) {
        return Tokens.sha256(token == null ? "" : token);
    }

    private record Row(UUID id, UUID userId, UUID familyId, String deviceLabel, Instant expiresAt, Instant rotatedAt, Instant revokedAt,
                       String status) { }
}
