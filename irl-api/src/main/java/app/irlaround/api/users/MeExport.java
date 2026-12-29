package app.irlaround.api.users;

import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.spi.Spi;
import org.springframework.stereotype.Component;

/**
 * The data export: the account, profile, interests, preferences and active sessions, plus the sections of every
 * {@link Spi.ExportContributor}. It never contains password-like material (token hashes, push tokens, one-time codes).
 */
@Component
public class MeExport {
    private final Db db;
    private final MeService me;
    private final List<Spi.ExportContributor> contributors;
    private final Clock clock;

    public MeExport(Db db, MeService me, List<Spi.ExportContributor> contributors, Clock clock) {
        this.db = db;
        this.me = me;
        this.contributors = contributors;
        this.clock = clock;
    }

    public Map<String, Object> export(UUID userId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("exportedAt", clock.instant());
        out.put("account", account(userId));
        out.put("profile", profile(userId));
        out.put("interests", db.list("SELECT i.id, i.name_en, i.name_hi FROM irl.user_interests ui JOIN irl.interests i ON i.id = ui.interest_id "
                        + "WHERE ui.user_id = :u ORDER BY ui.created_at, i.id", Db.p("u", userId),
                (rs, n) -> Map.of("id", rs.getString("id"), "name", rs.getString("name_en"), "nameHi", rs.getString("name_hi"))));
        out.put("preferences", me.preferences(userId));
        out.put("sessions", db.list("SELECT min(created_at) AS started, max(device_label) AS label FROM irl.refresh_tokens WHERE user_id = :u "
                        + "GROUP BY family_id HAVING bool_or(revoked_at IS NULL AND rotated_at IS NULL AND expires_at > now()) ORDER BY started DESC",
                Db.p("u", userId), (rs, n) -> sessionRow(Db.instant(rs, "started"), rs.getString("label"))));
        for (Spi.ExportContributor contributor : contributors) contributor.export(userId).forEach(out::putIfAbsent);
        return out;
    }

    private static Map<String, Object> sessionRow(Object createdAt, String label) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("createdAt", createdAt);
        row.put("deviceLabel", label);
        return row;
    }

    private Map<String, Object> account(UUID userId) {
        return db.one("SELECT u.id, u.username, u.display_name, u.email, u.email_verified_at, u.role, u.status, u.locale, u.city_id, c.slug AS city_slug, "
                        + "u.referral_code, r.username AS referred_by, u.adult_confirmed_at, u.onboarding_done_at, u.created_at, u.last_seen_at, "
                        + "u.avatar_media_id FROM irl.users u LEFT JOIN irl.cities c ON c.id = u.city_id LEFT JOIN irl.users r ON r.id = u.referred_by "
                        + "WHERE u.id = :id", Db.p("id", userId), (rs, n) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", Db.uuid(rs, "id"));
                    row.put("username", rs.getString("username"));
                    row.put("displayName", rs.getString("display_name"));
                    row.put("email", rs.getString("email"));
                    row.put("emailVerifiedAt", Db.instant(rs, "email_verified_at"));
                    row.put("role", rs.getString("role"));
                    row.put("status", rs.getString("status"));
                    row.put("locale", rs.getString("locale"));
                    row.put("cityId", Db.uuid(rs, "city_id"));
                    row.put("citySlug", rs.getString("city_slug"));
                    row.put("referralCode", rs.getString("referral_code"));
                    row.put("referredBy", rs.getString("referred_by"));
                    row.put("adultConfirmedAt", Db.instant(rs, "adult_confirmed_at"));
                    row.put("onboardingDoneAt", Db.instant(rs, "onboarding_done_at"));
                    row.put("avatarImageId", Db.uuid(rs, "avatar_media_id"));
                    row.put("createdAt", Db.instant(rs, "created_at"));
                    row.put("lastSeenAt", Db.instant(rs, "last_seen_at"));
                    return row;
                }).orElseThrow(ApiException::unauthorized);
    }

    private Map<String, Object> profile(UUID userId) {
        return db.one("SELECT bio, website, instagram_handle, visibility, activity_visibility, going_visibility, show_attended FROM irl.user_profiles WHERE user_id = :u",
                Db.p("u", userId), (rs, n) -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("bio", rs.getString("bio"));
                    row.put("website", rs.getString("website"));
                    row.put("instagramHandle", rs.getString("instagram_handle"));
                    row.put("visibility", rs.getString("visibility"));
                    row.put("activityVisibility", rs.getString("activity_visibility"));
                    row.put("goingVisibility", rs.getString("going_visibility"));
                    row.put("showAttended", rs.getBoolean("show_attended"));
                    return row;
                }).orElseGet(LinkedHashMap::new);
    }
}
