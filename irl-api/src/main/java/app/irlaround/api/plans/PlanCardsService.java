package app.irlaround.api.plans;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import app.irlaround.api.common.Db;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.model.Dtos.PlanMembership;
import app.irlaround.api.model.Dtos.PlanSummary;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.users.Users;
import org.springframework.stereotype.Service;

/**
 * Plan cards for lists and the home feed. A plan is shown to its members and invitees, and (for the feed) to people who follow
 * its host while it is still voting and open to anyone with the link. Blocked hosts are skipped.
 */
@Service
public class PlanCardsService implements Spi.PlanCards {
    private final Db db;
    private final Users users;
    private final Images images;

    public PlanCardsService(Db db, Users users, Images images) {
        this.db = db;
        this.users = users;
        this.images = images;
    }

    @Override
    public List<PlanSummary> load(Collection<UUID> ids, UUID viewer) {
        return summaries(ids, viewer, true);
    }

    /** Summaries without the visibility filter; the caller has already checked access. */
    List<PlanSummary> summaries(Collection<UUID> ids, UUID viewer) {
        return summaries(ids, viewer, false);
    }

    private List<PlanSummary> summaries(Collection<UUID> ids, UUID viewer, boolean filter) {
        List<UUID> wanted = ids.stream().filter(Objects::nonNull).distinct().toList();
        if (wanted.isEmpty()) return List.of();
        record Row(UUID id, String title, String timeLabel, java.time.Instant startsAt, String timeZone, String status, int members, int options, UUID host,
                   String meRole, String meStatus, ImageRef cover) { }
        String visibility = filter
                ? " AND (me.status IN ('joined', 'invited') OR (p.status = 'voting' AND p.join_policy = 'link' AND EXISTS (SELECT 1 FROM irl.follows f "
                + "WHERE f.follower_id = :viewer AND f.followee_id = coalesce(host.user_id, p.creator_id) AND f.status = 'accepted') AND "
                + Users.followsBack("coalesce(host.user_id, p.creator_id)", ":viewer") + " AND " + Users.notBlocked("p.creator_id", viewer) + "))"
                : "";
        List<Row> rows = db.list("SELECT p.id, p.title, p.time_label, p.starts_at, ci.timezone AS time_zone, p.status, "
                        + "(SELECT count(*) FROM irl.squad_plan_members m WHERE m.plan_id = p.id AND m.status = 'joined') AS members, "
                        + "(SELECT count(*) FROM irl.squad_plan_options o WHERE o.plan_id = p.id) AS options, coalesce(host.user_id, p.creator_id) AS host_id, "
                        + "me.role AS me_role, me.status AS me_status, " + Images.columns("cm", "cover") + " FROM irl.squad_plans p "
                        + "LEFT JOIN irl.cities ci ON ci.id = p.city_id "
                        + "LEFT JOIN irl.squad_plan_members me ON me.plan_id = p.id AND me.user_id = :viewer "
                        + "LEFT JOIN LATERAL (SELECT hm.user_id FROM irl.squad_plan_members hm WHERE hm.plan_id = p.id AND hm.role = 'host' LIMIT 1) host ON true "
                        + "LEFT JOIN LATERAL (SELECT CASE WHEN e.id IS NOT NULL THEN irl.event_cover(e.cover_media_id, e.venue_id, e.id, e.primary_category_id) "
                        + "WHEN v.id IS NOT NULL THEN irl.venue_cover(v.cover_media_id, v.id, v.venue_type, v.category_ids) END AS media_id FROM irl.squad_plan_options o "
                        + "LEFT JOIN irl.events e ON e.id = o.event_id LEFT JOIN irl.venues v ON v.id = o.venue_id WHERE o.plan_id = p.id "
                        + "ORDER BY (o.id = p.chosen_option_id) DESC, (coalesce(e.cover_media_id, v.cover_media_id) IS NULL), (e.id IS NULL AND v.id IS NULL), o.position, o.id LIMIT 1) cov ON true "
                        + "LEFT JOIN irl.media_assets cm ON cm.id = coalesce(cov.media_id, irl.stock_cover(p.id, 'category:free-activities', 'default')) AND cm.status = 'ready' "
                        + "WHERE p.id IN (:ids)" + visibility,
                Db.p("ids", wanted, "viewer", viewer),
                (rs, i) -> new Row(Db.uuid(rs, "id"), rs.getString("title"), rs.getString("time_label"), Db.instant(rs, "starts_at"),
                        rs.getString("time_zone"), rs.getString("status"), rs.getInt("members"), rs.getInt("options"), Db.uuid(rs, "host_id"), rs.getString("me_role"),
                        rs.getString("me_status"), images.read(rs, "cover")));
        Map<UUID, UserSummary> hosts = users.summaries(rows.stream().map(Row::host).toList());
        Map<UUID, PlanSummary> byId = new HashMap<>();
        for (Row r : rows) {
            UserSummary host = hosts.get(r.host());
            if (host == null) continue;
            byId.put(r.id(), new PlanSummary(r.id(), r.title(), r.timeLabel(), r.startsAt(), r.timeZone(), r.status(), r.members(), r.options(), host, r.cover(),
                    r.meRole() == null ? null : new PlanMembership(r.meRole(), r.meStatus())));
        }
        List<PlanSummary> ordered = new ArrayList<>();
        for (UUID id : wanted) if (byId.containsKey(id)) ordered.add(byId.get(id));
        return ordered;
    }
}
