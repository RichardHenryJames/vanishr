package app.irlaround.api.auth;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.AuthResult;
import app.irlaround.api.security.Tokens;
import app.irlaround.api.users.Users;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Turns a verified credential (email code, Google, Apple) into an account and a session. Finds the user by identity, else by the
 * verified email (so the same person signing in another way lands on the same account), else creates one.
 */
@Component("irlAuthService")
public class AuthService {
    /** What a provider proved. Email addresses are only used when {@code emailVerified}. */
    public record Credential(String provider, String subject, String email, boolean emailVerified, String name) {
        @Override public String toString() { return "Credential[redacted]"; }
    }

    /** What the client asked for besides proving who it is. */
    public record SignUp(String referralCode, Boolean adultConfirmed, String locale, String deviceLabel) { }

    private record Outcome(UUID userId, boolean created, RefreshTokens.Issued refresh) { }

    private record Existing(UUID id, String email, boolean emailVerified, String status, boolean adult, String role) { }

    private final Db db;
    private final Tokens tokens;
    private final RefreshTokens refreshTokens;
    private final EmailOtps otps;
    private final Users users;
    private final ObjectMapper json;
    private final AuditLog audit;
    private final TransactionTemplate transaction;
    private final List<String> adminEmails;

    public AuthService(Db db, Tokens tokens, RefreshTokens refreshTokens, EmailOtps otps, Users users, ObjectMapper json,
                       AuditLog audit, IrlProperties properties, PlatformTransactionManager transactions) {
        this.db = db;
        this.tokens = tokens;
        this.refreshTokens = refreshTokens;
        this.otps = otps;
        this.users = users;
        this.json = json;
        this.audit = audit;
        this.adminEmails = properties.adminEmails().stream().map(String::strip).filter(e -> !e.isEmpty()).toList();
        this.transaction = new TransactionTemplate(transactions);
    }

    /** @param otpId the checked email code to consume with the sign-in, or null for Google and Apple */
    public AuthResult signIn(Credential credential, SignUp request, UUID otpId) {
        return signIn(credential, request, otpId, false);
    }

    /** Sign-in with the store-review code: only ever an ordinary account (never staff), and every use is audited. */
    public AuthResult signInForReview(Credential credential, SignUp request) {
        return signIn(credential, request, null, true);
    }

    private AuthResult signIn(Credential credential, SignUp request, UUID otpId, boolean review) {
        Outcome outcome;
        try {
            outcome = transaction.execute(status -> signInInTransaction(credential, request, otpId, review));
        } catch (DuplicateKeyException race) {
            // Two first sign-ins of the same person at once: the second finds the account the first created.
            outcome = transaction.execute(status -> signInInTransaction(credential, request, otpId, review));
        }
        return result(outcome.userId(), outcome.refresh(), outcome.created());
    }

    /** New access token and a rotated refresh token for the owner of {@code presented}. */
    public AuthResult refresh(String presented) {
        RefreshTokens.Rotated rotated = refreshTokens.rotate(presented);
        db.update("UPDATE irl.users SET last_seen_at = now() WHERE id = :id", Db.p("id", rotated.userId()));
        return result(rotated.userId(), rotated.issued(), false);
    }

    private AuthResult result(UUID userId, RefreshTokens.Issued refresh, boolean created) {
        Tokens.Access access = tokens.issue(userId);
        return new AuthResult(access.token(), access.expiresAt(), refresh.token(), users.me(userId), created);
    }

    private Outcome signInInTransaction(Credential credential, SignUp request, UUID otpId, boolean review) {
        Existing existing = findByIdentity(credential);
        if (existing == null && credential.emailVerified() && credential.email() != null) existing = findByEmail(credential.email());
        UUID userId;
        boolean created = false;
        if (existing != null) {
            requireActive(existing);
            if (review && !"user".equals(existing.role())) throw ApiException.forbidden("This account can't be used for review access.");
            userId = existing.id();
            if (!hasIdentity(credential)) addIdentity(userId, credential);
            if (credential.emailVerified() && !existing.emailVerified() && credential.email() != null
                    && credential.email().equalsIgnoreCase(existing.email()))
                db.update("UPDATE irl.users SET email_verified_at = now() WHERE id = :id", Db.p("id", userId));
            if (Boolean.TRUE.equals(request.adultConfirmed()) && !existing.adult())
                db.update("UPDATE irl.users SET adult_confirmed_at = now() WHERE id = :id", Db.p("id", userId));
        } else {
            if (!Boolean.TRUE.equals(request.adultConfirmed()))
                throw ApiException.invalid("adultConfirmed", "Confirm that you are 18 or older to create an account.");
            userId = createUser(credential, request);
            created = true;
        }
        if (otpId != null && !otps.consume(otpId)) throw ApiException.invalid("code", "That code is not right or has expired. Request a new one.");
        db.update("UPDATE irl.users SET last_seen_at = now() WHERE id = :id", Db.p("id", userId));
        if (!review) promoteAdmin(userId, credential);
        if (review) audit.record(userId, "auth.review_sign_in", "user", userId.toString(), Map.of("created", created));
        return new Outcome(userId, created, refreshTokens.start(userId, request.deviceLabel()));
    }

    /** The owner's addresses (IRL_ADMIN_EMAILS) become admins when they prove the address by signing in: the only way to get the first one. */
    private void promoteAdmin(UUID userId, Credential c) {
        if (!c.emailVerified() || c.email() == null || adminEmails.stream().noneMatch(c.email()::equalsIgnoreCase)) return;
        if (db.update("UPDATE irl.users SET role = 'admin', updated_at = now() WHERE id = :id AND role <> 'admin' AND status = 'active'", Db.p("id", userId)) == 1)
            audit.record(userId, "user.role", "user", userId.toString(), Map.of("role", "admin", "reason", "admin email"));
    }

    private Existing findByIdentity(Credential c) {
        return db.one("SELECT u.id, u.email, u.email_verified_at, u.status, u.adult_confirmed_at, u.role FROM irl.auth_identities i "
                        + "JOIN irl.users u ON u.id = i.user_id WHERE i.provider = :p AND i.subject = :s",
                Db.p("p", c.provider(), "s", c.subject()), (rs, i) -> existing(rs)).orElse(null);
    }

    private Existing findByEmail(String email) {
        return db.one("SELECT id, email, email_verified_at, status, adult_confirmed_at, role FROM irl.users WHERE email = CAST(:e AS citext)",
                Db.p("e", email), (rs, i) -> existing(rs)).orElse(null);
    }

    private static Existing existing(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new Existing(Db.uuid(rs, "id"), rs.getString("email"), rs.getObject("email_verified_at") != null, rs.getString("status"),
                rs.getObject("adult_confirmed_at") != null, rs.getString("role"));
    }

    private static void requireActive(Existing user) {
        if ("suspended".equals(user.status()))
            throw ApiException.forbidden("This account is suspended. Contact support if you think this is a mistake.");
        if (!"active".equals(user.status())) throw ApiException.forbidden("This account was deleted and can't be used to sign in.");
    }

    private boolean hasIdentity(Credential c) {
        return db.exists("SELECT 1 FROM irl.auth_identities WHERE provider = :p AND subject = :s", Db.p("p", c.provider(), "s", c.subject()));
    }

    private void addIdentity(UUID userId, Credential c) {
        db.update("INSERT INTO irl.auth_identities (user_id, provider, subject, email) VALUES (:u, :p, :s, CAST(:e AS citext)) "
                        + "ON CONFLICT (provider, subject) DO NOTHING",
                Db.p("u", userId, "p", c.provider(), "s", c.subject(), "e", c.emailVerified() ? c.email() : null));
    }

    /** No ON CONFLICT: if a concurrent first sign-in already claimed this identity the insert fails and the whole attempt is retried. */
    private void addFirstIdentity(UUID userId, Credential c) {
        db.update("INSERT INTO irl.auth_identities (user_id, provider, subject, email) VALUES (:u, :p, :s, CAST(:e AS citext))",
                Db.p("u", userId, "p", c.provider(), "s", c.subject(), "e", c.emailVerified() ? c.email() : null));
    }

    private UUID createUser(Credential credential, SignUp request) {
        UUID id = UUID.randomUUID();
        String email = credential.emailVerified() ? credential.email() : null;
        String displayName = displayName(credential.name(), email);
        String locale = "hi".equals(request.locale()) ? "hi" : "en";
        boolean inserted = false;
        for (String username : Usernames.candidates(Usernames.base(displayName, email))) {
            if (Usernames.reserved(username) || !Usernames.VALID.matcher(username).matches()) continue;
            inserted = db.update("INSERT INTO irl.users (id, email, email_verified_at, username, display_name, locale, referral_code, adult_confirmed_at) "
                            + "VALUES (:id, CAST(:email AS citext), CASE WHEN CAST(:email AS text) IS NULL THEN NULL ELSE now() END, "
                            + "CAST(:username AS citext), :name, :locale, :code, now()) ON CONFLICT (username) DO NOTHING",
                    Db.p("id", id, "email", email, "username", username, "name", displayName, "locale", locale,
                            "code", Text.code(8))) == 1;
            if (inserted) break;
        }
        if (!inserted) throw new IllegalStateException("No free username could be generated");
        db.update("INSERT INTO irl.user_preferences (user_id, notifications) VALUES (:id, CAST(:n AS jsonb))",
                Db.p("id", id, "n", preferencesJson()));
        db.update("INSERT INTO irl.user_profiles (user_id) VALUES (:id)", Db.p("id", id));
        addFirstIdentity(id, credential);
        recordReferral(id, request.referralCode());
        return id;
    }

    private String preferencesJson() {
        try {
            return json.writeValueAsString(Users.defaultNotificationPreferences());
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Default preferences could not be written");
        }
    }

    /** A valid code of another active user, recorded once, only for a brand-new account. Anything else is ignored. */
    private void recordReferral(UUID newUser, String rawCode) {
        String code = Text.clean(rawCode);
        if (code == null || code.length() > 32) return;
        UUID referrer = db.one("SELECT id FROM irl.users WHERE referral_code = :c AND status = 'active' AND id <> :u",
                Db.p("c", code.toUpperCase(Locale.ROOT), "u", newUser), (rs, i) -> Db.uuid(rs, "id")).orElse(null);
        if (referrer == null) return;
        int recorded = db.update("INSERT INTO irl.referral_signups (referee_id, referrer_id, code) VALUES (:r, :p, :c) ON CONFLICT DO NOTHING",
                Db.p("r", newUser, "p", referrer, "c", code.toUpperCase(Locale.ROOT)));
        if (recorded == 1) db.update("UPDATE irl.users SET referred_by = :p WHERE id = :r", Db.p("r", newUser, "p", referrer));
    }

    static String displayName(String provided, String email) {
        String name = Text.clean(provided);
        if (name != null) name = name.replaceAll("\\s+", " ");
        if (name == null && email != null && email.indexOf('@') > 0) {
            String local = email.substring(0, email.indexOf('@')).replaceAll("\\+.*$", "").replaceAll("[._\\-]+", " ").strip();
            StringBuilder titled = new StringBuilder();
            for (String word : local.split(" ")) {
                if (word.isEmpty()) continue;
                if (titled.length() > 0) titled.append(' ');
                titled.append(word.substring(0, 1).toUpperCase(Locale.ROOT)).append(word.substring(1).toLowerCase(Locale.ROOT));
            }
            name = titled.length() == 0 ? null : titled.toString();
        }
        if (name == null) return "New member";
        return name.codePointCount(0, name.length()) > 60 ? name.substring(0, name.offsetByCodePoints(0, 60)).strip() : name;
    }
}
