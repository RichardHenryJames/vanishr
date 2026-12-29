package app.irlaround.api.communities;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.CategoryChip;
import app.irlaround.api.model.Dtos.CommunitySummary;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.model.Dtos.Membership;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.security.Accounts;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.users.Users;
import org.springframework.stereotype.Service;

/** Community cards for lists, search and the home feed. Private, pending, hidden and blocked communities are skipped per viewer. */
@Service
public class CommunityCardsService implements Spi.CommunityCards {
    static final int SAMPLE = 5;

    private final Db db;
    private final Users users;
    private final Images images;
    private final Accounts accounts;

    public CommunityCardsService(Db db, Users users, Images images, Accounts accounts) {
        this.db = db;
        this.users = users;
        this.images = images;
        this.accounts = accounts;
    }

    /** SQL condition: may {@code :viewer} see community alias {@code c}, given the viewer's membership row alias {@code me}? Binds :viewer and :staff. */
    static String visible(String c, String me, UUID viewer) {
        return "(:staff OR (" + c + ".status = 'active' AND (" + c + ".visibility = 'public' OR " + me + ".status = 'active' OR EXISTS (SELECT 1 FROM irl.invitations ci "
                + "WHERE ci.community_id = " + c + ".id AND ci.invitee_id = :viewer AND ci.status = 'pending')) AND "
                + Users.notBlocked(c + ".owner_id", viewer) + ") OR (" + c + ".owner_id = :viewer AND " + c + ".status IN ('active', 'pending_review')))";
    }

    @Override
    public List<CommunitySummary> load(Collection<UUID> ids, UUID viewer) {
        List<UUID> wanted = ids.stream().filter(Objects::nonNull).distinct().toList();
        if (wanted.isEmpty()) return List.of();
        boolean staff = viewer != null && accounts.isStaff(viewer);
        String lang = Viewer.lang();
        record Row(UUID id, CommunitySummary card) { }
        List<Row> rows = db.list("SELECT c.id, c.slug, ci.slug AS city_slug, c.name, c.description, c.category_id, cat.name_en, cat.name_hi, cat.color, cat.icon, "
                        + "c.member_count, c.visibility, c.join_policy, c.confidence, me.role AS me_role, me.status AS me_status, " + Images.columns("m", "cover")
                        + " FROM irl.communities c JOIN irl.cities ci ON ci.id = c.city_id LEFT JOIN irl.categories cat ON cat.id = c.category_id "
                        + "LEFT JOIN irl.community_members me ON me.community_id = c.id AND me.user_id = :viewer "
                        + "LEFT JOIN irl.media_assets m ON m.id = coalesce(c.cover_media_id, irl.stock_cover(c.id, 'category:' || coalesce(c.category_id, 'networking'), 'default')) "
                        + "AND m.status = 'ready' WHERE c.id IN (:ids) AND "
                        + visible("c", "me", viewer), Db.p("ids", wanted, "viewer", viewer, "staff", staff),
                (rs, i) -> {
                    ImageRef cover = images.read(rs, "cover");
                    String categoryId = rs.getString("category_id");
                    CategoryChip category = categoryId == null ? null : new CategoryChip(categoryId,
                            "hi".equals(lang) ? rs.getString("name_hi") : rs.getString("name_en"), rs.getString("color"), rs.getString("icon"));
                    String role = rs.getString("me_role");
                    Membership me = role == null ? null : new Membership(role, rs.getString("me_status"));
                    return new Row(Db.uuid(rs, "id"), new CommunitySummary(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("city_slug"),
                            rs.getString("name"), rs.getString("description"), cover, category, rs.getInt("member_count"), rs.getString("visibility"),
                            rs.getString("join_policy"), rs.getString("confidence"), me, List.of()));
                });
        Map<UUID, List<UserSummary>> samples = samples(rows.stream().map(Row::id).toList(), viewer);
        Map<UUID, CommunitySummary> byId = new HashMap<>();
        for (Row row : rows) {
            CommunitySummary c = row.card();
            byId.put(row.id(), new CommunitySummary(c.id(), c.slug(), c.citySlug(), c.name(), c.description(), c.cover(), c.category(),
                    c.memberCount(), c.visibility(), c.joinPolicy(), c.confidence(), c.me(), samples.getOrDefault(row.id(), List.of())));
        }
        List<CommunitySummary> ordered = new ArrayList<>();
        for (UUID id : wanted) if (byId.containsKey(id)) ordered.add(byId.get(id));
        return ordered;
    }

    private Map<UUID, List<UserSummary>> samples(List<UUID> communityIds, UUID viewer) {
        Map<UUID, List<UserSummary>> result = new LinkedHashMap<>();
        if (communityIds.isEmpty()) return result;
        record Pair(UUID community, UUID user) { }
        List<Pair> pairs = db.list("SELECT c.id AS community_id, s.user_id FROM irl.communities c CROSS JOIN LATERAL (SELECT cm.user_id "
                        + "FROM irl.community_members cm WHERE cm.community_id = c.id AND cm.status = 'active' AND "
                        + Users.notBlocked("cm.user_id", viewer) + " ORDER BY cm.joined_at, cm.user_id LIMIT " + SAMPLE + ") s WHERE c.id IN (:ids)",
                Db.p("ids", communityIds, "viewer", viewer), (rs, i) -> new Pair(Db.uuid(rs, "community_id"), Db.uuid(rs, "user_id")));
        Map<UUID, UserSummary> summaries = users.summaries(pairs.stream().map(Pair::user).toList());
        for (Pair pair : pairs) {
            UserSummary summary = summaries.get(pair.user());
            if (summary != null) result.computeIfAbsent(pair.community(), k -> new ArrayList<>()).add(summary);
        }
        return result;
    }
}
