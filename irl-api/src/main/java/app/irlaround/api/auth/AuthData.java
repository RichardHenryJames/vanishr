package app.irlaround.api.auth;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/** Sign-in data: linked identities, refresh-token families and pending email codes. Erased with the account. */
@Component
public class AuthData implements Spi.ErasureContributor, Spi.ExportContributor {
    private final Db db;

    public AuthData(Db db) {
        this.db = db;
    }

    @Override
    public void erase(UUID userId) {
        db.update("DELETE FROM irl.email_otps WHERE email = (SELECT email FROM irl.users WHERE id = :u)", Db.p("u", userId));
        db.update("DELETE FROM irl.refresh_tokens WHERE user_id = :u", Db.p("u", userId));
        db.update("DELETE FROM irl.auth_identities WHERE user_id = :u", Db.p("u", userId));
    }

    /** Providers and addresses only; the provider's own subject identifier is not an end-user value. */
    @Override
    public Map<String, Object> export(UUID userId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("identities", db.list("SELECT provider, email, created_at FROM irl.auth_identities WHERE user_id = :u ORDER BY created_at",
                Db.p("u", userId), (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("provider", rs.getString("provider"));
                    row.put("email", rs.getString("email"));
                    row.put("linkedAt", Db.instant(rs, "created_at"));
                    return row;
                }));
        return out;
    }
}
