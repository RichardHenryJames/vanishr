package app.irlaround.api.social;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.CityRef;
import app.irlaround.api.model.Dtos.CommunitySummary;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.Interest;
import app.irlaround.api.model.Dtos.ProfileCounts;
import app.irlaround.api.model.Dtos.Relationship;
import app.irlaround.api.model.Dtos.UserProfile;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.users.Users;
import org.springframework.stereotype.Service;

/**
 * Builds {@code UserProfile} for any viewer. Rules: deleted, suspended and blocked-either-way users are 404; email is never
 * included; details need a public profile or an accepted follow; {@code upcoming} and {@code attended} also honour the
 * activity visibility, and {@code attended} additionally needs the owner's opt-in.
 */
@Service
public class ProfileService {
    static final int SHOWN = 12;

    private record Core(UUID id, String visibility, String activity, boolean showAttended, String bio, String website, String instagram,
                        String citySlug, String cityName, UserSummary summary) { }

    private final Db db;
    private final Users users;
    private final Images images;
    private final SocialService social;
    private final Cards cards;
    private final Spi.CommunityCards communities;

    public ProfileService(Db db, Users users, Images images, SocialService social, Cards cards, Spi.CommunityCards communities) {
        this.db = db;
        this.users = users;
        this.images = images;
        this.social = social;
        this.cards = cards;
        this.communities = communities;
    }

    public UserProfile profile(UUID viewer, String usernameOrId) {
        UUID id = social.resolve(usernameOrId);
        if (viewer != null && !viewer.equals(id) && users.blockedEither(viewer, id)) throw ApiException.notFound();
        Core core = db.one("SELECT u.id, u.username, u.display_name, coalesce(p.visibility, 'public') AS visibility, "
                        + "coalesce(p.activity_visibility, 'followers') AS activity, coalesce(p.show_attended, false) AS show_attended, "
                        + "p.bio, p.website, p.instagram_handle, c.slug AS city_slug, c.name AS city_name, " + Images.columns("m", "avatar")
                        + " FROM irl.users u LEFT JOIN irl.user_profiles p ON p.user_id = u.id LEFT JOIN irl.cities c ON c.id = u.city_id "
                        + "LEFT JOIN irl.media_assets m ON m.id = u.avatar_media_id AND m.status = 'ready' WHERE u.id = :id AND u.status = 'active'",
                Db.p("id", id), (rs, i) -> new Core(Db.uuid(rs, "id"), rs.getString("visibility"), rs.getString("activity"),
                        rs.getBoolean("show_attended"), rs.getString("bio"), rs.getString("website"), rs.getString("instagram_handle"),
                        rs.getString("city_slug"), rs.getString("city_name"),
                        new UserSummary(Db.uuid(rs, "id"), rs.getString("username"), rs.getString("display_name"), images.read(rs, "avatar"))))
                .orElseThrow(ApiException::notFound);

        boolean self = id.equals(viewer);
        String following = "none";
        boolean followedBy = false;
        if (viewer != null && !self) {
            following = db.one("SELECT status FROM irl.follows WHERE follower_id = :v AND followee_id = :t", Db.p("v", viewer, "t", id),
                    (rs, i) -> rs.getString(1)).orElse("none");
            followedBy = users.follows(id, viewer);
        }
        Relationship relationship = new Relationship(following, followedBy, false, self);
        boolean unlocked = self || "public".equals(core.visibility()) || "accepted".equals(following);
        int followers = (int) db.count("SELECT count(*) FROM irl.follows WHERE followee_id = :t AND status = 'accepted'", Db.p("t", id));
        int followingCount = (int) db.count("SELECT count(*) FROM irl.follows WHERE follower_id = :t AND status = 'accepted'", Db.p("t", id));

        if (!unlocked) {
            return new UserProfile(core.summary(), null, null, null, null, List.of(), new ProfileCounts(followers, followingCount, 0),
                    relationship, true, List.of(), List.of(), null);
        }

        boolean activityVisible = users.allows(core.activity(), id, viewer);
        List<EventCard> upcoming = activityVisible ? cards.events(eventIds(id, true), viewer) : List.of();
        List<EventCard> attended = activityVisible && core.showAttended() ? cards.events(eventIds(id, false), viewer) : null;
        List<UUID> communityIds = communityIds(id, viewer);
        List<CommunitySummary> memberships = communityIds.isEmpty() ? List.of() : communities.load(communityIds, viewer);
        return new UserProfile(core.summary(), core.bio(), core.website(), core.instagram(),
                core.citySlug() == null ? null : new CityRef(core.citySlug(), core.cityName()), interests(id),
                new ProfileCounts(followers, followingCount, memberships.size()), relationship, false, memberships, upcoming, attended);
    }

    private List<UUID> eventIds(UUID user, boolean upcoming) {
        String sql = upcoming
                ? "SELECT e.id FROM irl.event_attendees a JOIN irl.events e ON e.id = a.event_id WHERE a.user_id = :u AND e.status = 'published' "
                + "AND e.visibility = 'public' AND e.starts_at >= now() - interval '3 hours' ORDER BY e.starts_at, e.id LIMIT " + SHOWN
                : "SELECT e.id FROM irl.event_attendees a JOIN irl.events e ON e.id = a.event_id WHERE a.user_id = :u AND a.status = 'going' "
                + "AND e.status IN ('published', 'completed') AND e.visibility = 'public' AND e.starts_at < now() - interval '3 hours' "
                + "ORDER BY e.starts_at DESC, e.id LIMIT " + SHOWN;
        return db.column(sql, Db.p("u", user), UUID.class);
    }

    private List<UUID> communityIds(UUID user, UUID viewer) {
        return db.column("SELECT cm.community_id FROM irl.community_members cm JOIN irl.communities c ON c.id = cm.community_id "
                + "WHERE cm.user_id = :u AND cm.status = 'active' AND c.status = 'active' AND (c.visibility = 'public' OR EXISTS ("
                + "SELECT 1 FROM irl.community_members vm WHERE vm.community_id = c.id AND vm.user_id = :v AND vm.status = 'active')) "
                + "ORDER BY cm.joined_at DESC, cm.community_id LIMIT " + SHOWN, Db.p("u", user, "v", viewer), UUID.class);
    }

    private List<Interest> interests(UUID user) {
        return db.list("SELECT i.id, i.category_id, i.name_en, i.name_hi FROM irl.user_interests ui JOIN irl.interests i ON i.id = ui.interest_id "
                        + "WHERE ui.user_id = :u ORDER BY ui.created_at, i.id", Db.p("u", user), (rs, i) -> {
                    Map<String, String> names = new LinkedHashMap<>();
                    names.put("en", rs.getString("name_en"));
                    names.put("hi", rs.getString("name_hi"));
                    return new Interest(rs.getString("id"), rs.getString("category_id"), names);
                });
    }
}
