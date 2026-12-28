package app.irlaround.api.catalog;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/** "Tell me when my city opens" signups. Only an email and the city are stored, and the signup is erased with the account. */
@Component
public class Waitlist implements Spi.ErasureContributor, Spi.ExportContributor {
    private final Db db;

    public Waitlist(Db db) {
        this.db = db;
    }

    /** Idempotent: a second signup of the same address for the same city changes nothing and reveals nothing. */
    public void join(String citySlug, String rawEmail) {
        String email = Text.email(rawEmail);
        var city = db.one("SELECT id, status FROM irl.cities WHERE slug = :s AND status IN ('live', 'coming_soon')", Db.p("s", citySlug),
                (rs, i) -> new Object[]{Db.uuid(rs, "id"), rs.getString("status")}).orElseThrow(ApiException::notFound);
        if (!"coming_soon".equals(city[1])) throw ApiException.conflict("This city is already open, so there is no waitlist.");
        db.update("INSERT INTO irl.city_waitlist (city_id, email) VALUES (:c, CAST(:e AS citext)) ON CONFLICT DO NOTHING",
                Db.p("c", (UUID) city[0], "e", email));
    }

    @Override
    public void erase(UUID userId) {
        db.update("DELETE FROM irl.city_waitlist WHERE email = (SELECT email FROM irl.users WHERE id = :u)", Db.p("u", userId));
    }

    @Override
    public Map<String, Object> export(UUID userId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("waitlist", db.list("SELECT c.slug, w.created_at FROM irl.city_waitlist w LEFT JOIN irl.cities c ON c.id = w.city_id "
                        + "WHERE w.email = (SELECT email FROM irl.users WHERE id = :u) ORDER BY w.created_at", Db.p("u", userId), (rs, i) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("city", rs.getString("slug"));
                    row.put("joinedAt", Db.instant(rs, "created_at"));
                    return row;
                }));
        return out;
    }
}
