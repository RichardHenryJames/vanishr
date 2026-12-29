package app.irlaround.api.users;

import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.FollowCounts;
import app.irlaround.api.model.Dtos.Me;
import app.irlaround.api.model.Dtos.ProfileSettings;
import app.irlaround.api.model.Dtos.UserSummary;
import org.springframework.stereotype.Component;

/** Shared user lookups: summaries, blocks, follow state, privacy checks and the caller's own record. */
@Component
public class Users {
    private final Db db;
    private final Images images;

    public Users(Db db, Images images) {
        this.db = db;
        this.images = images;
    }

    public Map<UUID, UserSummary> summaries(Collection<UUID> ids) {
        List<UUID> wanted = ids.stream().filter(Objects::nonNull).distinct().toList();
        Map<UUID, UserSummary> result = new HashMap<>();
        if (wanted.isEmpty()) return result;
        db.list("SELECT u.id, u.username, u.display_name, " + Images.columns("m", "avatar")
                        + " FROM irl.users u LEFT JOIN irl.media_assets m ON m.id = u.avatar_media_id AND m.status = 'ready'"
                        + " WHERE u.id IN (:ids)", Db.p("ids", wanted),
                (rs, i) -> new UserSummary(Db.uuid(rs, "id"), rs.getString("username"), rs.getString("display_name"), images.read(rs, "avatar")))
                .forEach(u -> result.put(u.id(), u));
        return result;
    }

    public UserSummary summary(UUID id) {
        return id == null ? null : summaries(List.of(id)).get(id);
    }

    /** Ordered list of summaries for the given ids. */
    public List<UserSummary> inOrder(List<UUID> ids) {
        Map<UUID, UserSummary> found = summaries(ids);
        return ids.stream().map(found::get).filter(Objects::nonNull).toList();
    }

    /** SQL condition excluding rows whose user column is blocked in either direction. Binds :viewer. */
    public static String notBlocked(String column, UUID viewer) {
        if (viewer == null) return "TRUE";
        return "NOT EXISTS (SELECT 1 FROM irl.blocks bx WHERE (bx.blocker_id = :viewer AND bx.blocked_id = " + column
                + ") OR (bx.blocker_id = " + column + " AND bx.blocked_id = :viewer))";
    }

    public boolean blockedEither(UUID a, UUID b) {
        if (a == null || b == null) return false;
        return db.exists("SELECT 1 FROM irl.blocks WHERE (blocker_id = :a AND blocked_id = :b) OR (blocker_id = :b AND blocked_id = :a)",
                Db.p("a", a, "b", b));
    }

    public boolean follows(UUID follower, UUID followee) {
        if (follower == null) return false;
        return db.exists("SELECT 1 FROM irl.follows WHERE follower_id = :a AND followee_id = :b AND status = 'accepted'",
                Db.p("a", follower, "b", followee));
    }

    /**
     * SQL condition: {@code owner} follows {@code viewer} back. Public profiles accept followers automatically, so whereabouts shared
     * with "followers" open only to people the owner follows too; a stranger cannot unlock them by following.
     */
    public static String followsBack(String owner, String viewer) {
        return "EXISTS (SELECT 1 FROM irl.follows fb WHERE fb.follower_id = " + owner + " AND fb.followee_id = " + viewer + " AND fb.status = 'accepted')";
    }

    /** Visibility rule for activity: public, followers (followed back, see {@link #followsBack}), or private (only self). */
    public boolean allows(String visibility, UUID owner, UUID viewer) {
        if (owner.equals(viewer)) return true;
        return switch (visibility) {
            case "public" -> true;
            case "followers" -> follows(viewer, owner) && follows(owner, viewer);
            default -> false;
        };
    }

    public UUID requireActive(UUID id) {
        if (!db.exists("SELECT 1 FROM irl.users WHERE id = :id AND status = 'active'", Db.p("id", id))) throw ApiException.notFound();
        return id;
    }

    public Me me(UUID id) {
        List<String> interests = db.column("SELECT interest_id FROM irl.user_interests WHERE user_id = :id ORDER BY created_at, interest_id",
                Db.p("id", id), String.class);
        FollowCounts counts = db.one("SELECT (SELECT count(*) FROM irl.follows WHERE followee_id = :id AND status = 'accepted') AS followers, "
                        + "(SELECT count(*) FROM irl.follows WHERE follower_id = :id AND status = 'accepted') AS following", Db.p("id", id),
                (rs, i) -> new FollowCounts(rs.getInt("followers"), rs.getInt("following"))).orElseThrow();
        List<UUID> organizers = db.column("SELECT organizer_id FROM irl.organizer_members WHERE user_id = :id", Db.p("id", id), UUID.class);
        return db.one("SELECT u.id, u.username, u.display_name, u.email, u.email_verified_at, u.role, u.locale, u.city_id, c.slug AS city_slug, "
                        + "u.referral_code, u.onboarding_done_at, u.adult_confirmed_at, p.bio, p.website, p.instagram_handle, "
                        + "coalesce(p.visibility, 'public') AS visibility, coalesce(p.activity_visibility, 'followers') AS activity, "
                        + "coalesce(p.show_attended, false) AS show_attended, coalesce(p.going_visibility, 'followers') AS going, " + Images.columns("m", "avatar")
                        + " FROM irl.users u LEFT JOIN irl.cities c ON c.id = u.city_id LEFT JOIN irl.user_profiles p ON p.user_id = u.id "
                        + "LEFT JOIN irl.media_assets m ON m.id = u.avatar_media_id WHERE u.id = :id AND u.status = 'active'", Db.p("id", id),
                (rs, i) -> new Me(
                        new UserSummary(Db.uuid(rs, "id"), rs.getString("username"), rs.getString("display_name"), images.read(rs, "avatar")),
                        rs.getString("email"), rs.getObject("email_verified_at") != null, rs.getString("role"), rs.getString("locale"),
                        Db.uuid(rs, "city_id"), rs.getString("city_slug"), rs.getString("referral_code"), interests,
                        new ProfileSettings(rs.getString("bio"), rs.getString("website"), rs.getString("instagram_handle"),
                                rs.getString("visibility"), rs.getString("activity"), rs.getString("going"), rs.getBoolean("show_attended")),
                        rs.getObject("onboarding_done_at") != null, rs.getObject("adult_confirmed_at") != null, counts, organizers))
                .orElseThrow(ApiException::unauthorized);
    }

    public static Map<String, Boolean> defaultNotificationPreferences() {
        Map<String, Boolean> prefs = new LinkedHashMap<>();
        for (String key : List.of("follows", "invites", "plans", "reminders", "community", "organizer", "messages", "going")) prefs.put(key, true);
        prefs.put("email", false);
        return prefs;
    }
}
