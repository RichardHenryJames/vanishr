package app.irlaround.api.users;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.security.Accounts;
import app.irlaround.api.spi.Spi;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Account deletion. In one transaction every module's {@link Spi.ErasureContributor} erases its personal data, then the users row
 * is anonymised (kept so content that stays public, such as an event someone created, keeps a valid author reference).
 * The account can never sign in again, and the email address can register a fresh account.
 */
@Component
public class MeDeletion {
    private static final Logger log = LoggerFactory.getLogger(MeDeletion.class);
    private static final Pattern MEDIA_KEY = Pattern.compile("[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}-(sm|md|lg)\\.jpg");
    private static final TypeReference<java.util.Map<String, String>> KEYS = new TypeReference<>() { };

    private final Db db;
    private final List<Spi.ErasureContributor> contributors;
    private final Accounts accounts;
    private final ObjectMapper json;
    private final Path mediaRoot;

    public MeDeletion(Db db, List<Spi.ErasureContributor> contributors, Accounts accounts, ObjectMapper json, IrlProperties properties) {
        this.db = db;
        this.contributors = contributors;
        this.accounts = accounts;
        this.json = json;
        this.mediaRoot = Path.of(properties.media().directory()).toAbsolutePath().normalize();
    }

    @Transactional
    public void delete(UUID userId) {
        var account = db.one("SELECT avatar_media_id FROM irl.users WHERE id = :id AND status = 'active' FOR UPDATE", Db.p("id", userId),
                (rs, i) -> new Object[]{Db.uuid(rs, "avatar_media_id")});
        if (account.isEmpty()) throw ApiException.unauthorized();
        for (Spi.ErasureContributor contributor : contributors) contributor.erase(userId);
        List<Path> files = removeAvatar((UUID) account.get()[0]);
        anonymise(userId);
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCommit() {
                accounts.invalidate(userId);
                files.forEach(MeDeletion.this::deleteQuietly);
            }
        });
    }

    private void anonymise(UUID userId) {
        String username;
        do {
            username = "deleted_" + Text.random("abcdefghijklmnopqrstuvwxyz0123456789", 8);
        } while (db.exists("SELECT 1 FROM irl.users WHERE username = CAST(:n AS citext)", Db.p("n", username)));
        String referral;
        do {
            referral = Text.code(8);
        } while (db.exists("SELECT 1 FROM irl.users WHERE referral_code = :c", Db.p("c", referral)));
        db.update("UPDATE irl.users SET username = CAST(:username AS citext), display_name = 'Deleted user', email = NULL, email_verified_at = NULL, "
                        + "avatar_media_id = NULL, referral_code = :code, referred_by = NULL, city_id = NULL, role = 'user', status = 'deleted', "
                        + "deleted_at = now(), onboarding_done_at = NULL, adult_confirmed_at = NULL, last_seen_at = NULL, updated_at = now() "
                        + "WHERE id = :id", Db.p("id", userId, "username", username, "code", referral));
    }

    /** Marks the avatar removed; its files go once nothing else (an event cover, a logo) still points at the same image. */
    private List<Path> removeAvatar(UUID media) {
        if (media == null) return List.of();
        db.update("UPDATE irl.users SET avatar_media_id = NULL WHERE avatar_media_id = :m", Db.p("m", media));
        var keys = db.one("SELECT object_keys::text AS keys FROM irl.media_assets WHERE id = :m", Db.p("m", media), (rs, i) -> rs.getString("keys"));
        db.update("UPDATE irl.media_assets SET status = 'removed' WHERE id = :m", Db.p("m", media));
        if (keys.isEmpty() || referencedElsewhere(media)) return List.of();
        List<Path> files = new ArrayList<>();
        try {
            for (String key : json.readValue(keys.get(), KEYS).values()) {
                Path file = mediaRoot.resolve(key).normalize();
                if (MEDIA_KEY.matcher(key).matches() && file.startsWith(mediaRoot)) files.add(file);
            }
        } catch (IOException e) {
            log.warn("Avatar files could not be listed for deletion");
        }
        return files;
    }

    /** Looks up every foreign key that points at media_assets, so tables added by other modules are covered too. */
    private boolean referencedElsewhere(UUID media) {
        List<String[]> references = db.list("SELECT c.conrelid::regclass::text AS tbl, a.attname AS col FROM pg_constraint c "
                        + "JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1] "
                        + "WHERE c.contype = 'f' AND c.confrelid = 'irl.media_assets'::regclass AND array_length(c.conkey, 1) = 1",
                Db.p(), (rs, i) -> new String[]{rs.getString("tbl"), rs.getString("col")});
        for (String[] reference : references) {
            if (db.exists("SELECT 1 FROM " + reference[0] + " WHERE \"" + reference[1].replace("\"", "\"\"") + "\" = :m", Db.p("m", media))) return true;
        }
        return false;
    }

    private void deleteQuietly(Path file) {
        try {
            Files.deleteIfExists(file);
        } catch (IOException e) {
            log.warn("An avatar file could not be deleted");
        }
    }
}
