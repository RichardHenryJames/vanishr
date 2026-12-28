package app.irlaround.api.admin;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.safety.ModerationLog;
import app.irlaround.api.safety.Notices;
import app.irlaround.api.users.Users;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Community moderation: approve (pending or hidden), hide and remove. */
@Service
public class AdminCommunities {
    static final List<String> STATUSES = List.of("active", "pending_review", "hidden", "removed");

    public record AdminCommunityRow(UUID id, String slug, String citySlug, String name, String status, String visibility, int memberCount,
                                    UserSummary owner, Instant createdAt, long reportCount) { }

    private record Row(UUID id, String slug, String citySlug, String name, String status, String visibility, int members, UUID owner, Instant createdAt,
                       long reports) { }

    private record Locked(String name, String slug, String status, UUID owner, String citySlug) { }

    private final Db db;
    private final Users users;
    private final AuditLog audit;
    private final ModerationLog moderation;
    private final Notices notices;

    public AdminCommunities(Db db, Users users, AuditLog audit, ModerationLog moderation, Notices notices) {
        this.db = db;
        this.users = users;
        this.audit = audit;
        this.moderation = moderation;
        this.notices = notices;
    }

    public Cursors.Page<AdminCommunityRow> list(String status, String city, String q, String cursor, Integer requestedLimit) {
        if (status != null && !status.isBlank() && !STATUSES.contains(status)) throw ApiException.invalid("status", "Use active, pending_review, hidden or removed.");
        int limit = Cursors.limit(requestedLimit);
        boolean ascending = "pending_review".equals(status);
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        StringBuilder sql = new StringBuilder(select()).append(" WHERE TRUE");
        if (status != null && !status.isBlank()) {
            sql.append(" AND x.status = :status");
            Db.add(p, "status", status);
        }
        if (city != null && !city.isBlank()) {
            sql.append(" AND c.slug = :city");
            Db.add(p, "city", city);
        }
        String term = Text.clean(q);
        if (term != null) {
            Db.add(p, "q", "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            sql.append(" AND x.name ILIKE :q ESCAPE '\\'");
        }
        Keyset.after(sql, p, cursor, "x.created_at", "x.id", ascending, true);
        sql.append(Keyset.order("x.created_at", "x.id", ascending)).append(" LIMIT :limit");
        List<Row> rows = db.list(sql.toString(), p, AdminCommunities::row);
        return Keyset.page(rows, limit, Row::createdAt, Row::id, this::map);
    }

    public AdminCommunityRow one(UUID id) {
        List<Row> rows = db.list(select() + " WHERE x.id = :id", Db.p("id", id), AdminCommunities::row);
        if (rows.isEmpty()) throw ApiException.notFound();
        return map(rows).get(0);
    }

    @Transactional
    public AdminCommunityRow approve(UUID actor, UUID id, String reason) {
        String note = note(reason);
        Locked community = lock(id);
        if (community.status().equals("active")) throw ApiException.conflict("That community is already live.");
        if (community.status().equals("removed")) throw ApiException.conflict("A removed community can't be approved.");
        db.update("UPDATE irl.communities SET status = 'active', updated_at = now() WHERE id = :id", Db.p("id", id));
        moderation.record(actor, "approve", "community", id.toString(), null, note);
        audit.record(actor, "community.approve", "community", id.toString(), meta(community.status(), note));
        if (community.status().equals("pending_review"))
            notices.send(community.owner(), "community_update", "community_approved", community.name(),
                    null, new TargetRef("community", id, community.citySlug(), community.slug(), null), "community-approved:" + id);
        return one(id);
    }

    @Transactional
    public AdminCommunityRow hide(UUID actor, UUID id, String reason) {
        String note = note(reason);
        Locked community = lock(id);
        if (!community.status().equals("active") && !community.status().equals("pending_review")) throw ApiException.conflict("Only live or waiting communities can be hidden.");
        db.update("UPDATE irl.communities SET status = 'hidden', updated_at = now() WHERE id = :id", Db.p("id", id));
        moderation.record(actor, "hide", "community", id.toString(), null, note);
        audit.record(actor, "community.hide", "community", id.toString(), meta(community.status(), note));
        return one(id);
    }

    @Transactional
    public AdminCommunityRow remove(UUID actor, UUID id, String reason) {
        String note = note(reason);
        Locked community = lock(id);
        if (community.status().equals("removed")) throw ApiException.conflict("That community is already removed.");
        db.update("UPDATE irl.communities SET status = 'removed', updated_at = now() WHERE id = :id", Db.p("id", id));
        moderation.record(actor, "remove", "community", id.toString(), null, note);
        audit.record(actor, "community.remove", "community", id.toString(), meta(community.status(), note));
        return one(id);
    }

    private Locked lock(UUID id) {
        return db.one("SELECT x.name, x.slug, x.status, x.owner_id, c.slug AS city_slug FROM irl.communities x JOIN irl.cities c ON c.id = x.city_id "
                        + "WHERE x.id = :id FOR UPDATE OF x", Db.p("id", id),
                (rs, i) -> new Locked(rs.getString("name"), rs.getString("slug"), rs.getString("status"), Db.uuid(rs, "owner_id"), rs.getString("city_slug")))
                .orElseThrow(ApiException::notFound);
    }

    private static String note(String reason) {
        String note = Text.clean(reason);
        Text.checks().require(note == null || note.length() <= 500, "reason", "Use at most 500 characters.").verify();
        return note;
    }

    private static Map<String, Object> meta(String from, String note) {
        Map<String, Object> meta = new java.util.LinkedHashMap<>();
        meta.put("from", from);
        if (note != null) meta.put("reason", note);
        return meta;
    }

    private static String select() {
        return "SELECT x.id, x.slug, c.slug AS city_slug, x.name, x.status, x.visibility, x.member_count, x.owner_id, x.created_at, "
                + "(SELECT count(*) FROM irl.reports r WHERE r.target_type = 'community' AND r.target_id = x.id::text AND r.status <> 'dismissed') AS reports "
                + "FROM irl.communities x JOIN irl.cities c ON c.id = x.city_id";
    }

    private static Row row(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        return new Row(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("city_slug"), rs.getString("name"), rs.getString("status"),
                rs.getString("visibility"), rs.getInt("member_count"), Db.uuid(rs, "owner_id"), Db.instant(rs, "created_at"), rs.getLong("reports"));
    }

    private List<AdminCommunityRow> map(List<Row> rows) {
        Map<UUID, UserSummary> owners = users.summaries(rows.stream().map(Row::owner).toList());
        return rows.stream().map(r -> new AdminCommunityRow(r.id(), r.slug(), r.citySlug(), r.name(), r.status(), r.visibility(), r.members(),
                owners.get(r.owner()), r.createdAt(), r.reports())).toList();
    }
}
