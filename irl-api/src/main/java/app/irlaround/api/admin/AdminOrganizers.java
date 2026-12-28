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
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.AdminOrganizerRow;
import app.irlaround.api.model.Dtos.OrganizerSummary;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.safety.ModerationLog;
import app.irlaround.api.safety.Notices;
import app.irlaround.api.users.Users;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Organizer verification: the pending list with the evidence, verify (which also publishes the organizer's events that were
 * waiting for review) and reject, both with a note the organizer receives.
 */
@Service
public class AdminOrganizers {
    static final List<String> STATUSES = List.of("pending", "verified", "rejected", "none", "all");

    private record Row(OrganizerSummary organizer, UUID owner, String verification, String evidence, UUID requestId, Instant requestedAt, long events,
                       Instant sortTime) { }

    private record Locked(String name, String slug, UUID owner, String verification, String status) { }

    private final Db db;
    private final Images images;
    private final Users users;
    private final AuditLog audit;
    private final ModerationLog moderation;
    private final Notices notices;

    public AdminOrganizers(Db db, Images images, Users users, AuditLog audit, ModerationLog moderation, Notices notices) {
        this.db = db;
        this.images = images;
        this.users = users;
        this.audit = audit;
        this.moderation = moderation;
        this.notices = notices;
    }

    /** Pending requests come oldest first (a work queue); the other views newest first. */
    public Cursors.Page<AdminOrganizerRow> list(String status, String q, String cursor, Integer requestedLimit) {
        String wanted = status == null || status.isBlank() ? "pending" : status;
        if (!STATUSES.contains(wanted)) throw ApiException.invalid("status", "Use pending, verified, rejected, none or all.");
        int limit = Cursors.limit(requestedLimit);
        boolean ascending = wanted.equals("pending");
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        StringBuilder sql = new StringBuilder(select()).append(" WHERE TRUE");
        if (!wanted.equals("all")) {
            sql.append(" AND o.verification_status = :status");
            Db.add(p, "status", wanted);
        }
        String term = Text.clean(q);
        if (term != null) {
            Db.add(p, "q", "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            sql.append(" AND o.name ILIKE :q ESCAPE '\\'");
        }
        String time = "coalesce(r.created_at, o.created_at)";
        Keyset.after(sql, p, cursor, time, "o.id", ascending, true);
        sql.append(Keyset.order(time, "o.id", ascending)).append(" LIMIT :limit");
        List<Row> rows = db.list(sql.toString(), p, this::row);
        return Keyset.page(rows, limit, Row::sortTime, r -> r.organizer().id(), this::map);
    }

    public AdminOrganizerRow one(UUID id) {
        List<Row> rows = db.list(select() + " WHERE o.id = :id", Db.p("id", id), this::row);
        if (rows.isEmpty()) throw ApiException.notFound();
        return map(rows).get(0);
    }

    @Transactional
    public AdminOrganizerRow verify(UUID actor, UUID id, String note) {
        String cleaned = optional(note);
        Locked organizer = lock(id);
        if (organizer.status().equals("suspended")) throw ApiException.conflict("A suspended organiser can't be verified.");
        if (organizer.verification().equals("verified")) throw ApiException.conflict("That organiser is already verified.");
        db.update("UPDATE irl.organizers SET verification_status = 'verified', verified_at = now(), verified_by = :a, updated_at = now() WHERE id = :id",
                Db.p("a", actor, "id", id));
        db.update("UPDATE irl.organizer_verification_requests SET status = 'approved', reviewed_by = :a, reviewed_at = now(), review_note = :n "
                + "WHERE organizer_id = :id AND status = 'pending'", Db.p("a", actor, "n", cleaned, "id", id));
        List<Object[]> published = db.list("UPDATE irl.events e SET status = 'published', published_at = coalesce(e.published_at, now()), updated_at = now() "
                        + "WHERE e.organizer_id = :id AND e.status = 'pending_review' "
                        + "RETURNING e.id, e.created_by, e.title, e.slug, (SELECT c.slug FROM irl.cities c WHERE c.id = e.city_id) AS city_slug", Db.p("id", id),
                (rs, i) -> new Object[]{Db.uuid(rs, "id"), Db.uuid(rs, "created_by"), rs.getString("title"), rs.getString("slug"), rs.getString("city_slug")});
        TargetRef target = new TargetRef("organizer", id, null, organizer.slug(), null);
        notices.send(organizer.owner(), "organizer_verified", "organizer_verified", organizer.name(), cleaned, target, null);
        for (Object[] event : published) {
            notices.send((UUID) event[1], "event_approved", "event_approved", (String) event[2], null,
                    new TargetRef("event", (UUID) event[0], (String) event[4], (String) event[3], null), "event-approved:" + event[0]);
            moderation.record(actor, "approve", "event", event[0].toString(), null, "organizer verified");
        }
        moderation.record(actor, "verify_organizer", "organizer", id.toString(), null, cleaned);
        audit.record(actor, "organizer.verify", "organizer", id.toString(), meta(cleaned, published.size()));
        return one(id);
    }

    @Transactional
    public AdminOrganizerRow reject(UUID actor, UUID id, String note) {
        String cleaned = Text.clean(note);
        Text.checks().require(cleaned != null && cleaned.length() >= 3, "note", "Tell the organiser why, so they can fix it.")
                .require(cleaned == null || cleaned.length() <= 500, "note", "Use at most 500 characters.").verify();
        Locked organizer = lock(id);
        if (!organizer.verification().equals("pending")) throw ApiException.conflict("There is no verification request to reject.");
        db.update("UPDATE irl.organizers SET verification_status = 'rejected', updated_at = now() WHERE id = :id", Db.p("id", id));
        db.update("UPDATE irl.organizer_verification_requests SET status = 'rejected', reviewed_by = :a, reviewed_at = now(), review_note = :n "
                + "WHERE organizer_id = :id AND status = 'pending'", Db.p("a", actor, "n", cleaned, "id", id));
        notices.send(organizer.owner(), "organizer_rejected", "organizer_rejected", organizer.name(), cleaned,
                new TargetRef("organizer", id, null, organizer.slug(), null), null);
        moderation.record(actor, "reject_organizer", "organizer", id.toString(), null, cleaned);
        audit.record(actor, "organizer.reject", "organizer", id.toString(), meta(cleaned, 0));
        return one(id);
    }

    private Locked lock(UUID id) {
        return db.one("SELECT name, slug, owner_id, verification_status, status FROM irl.organizers WHERE id = :id FOR UPDATE", Db.p("id", id),
                (rs, i) -> new Locked(rs.getString("name"), rs.getString("slug"), Db.uuid(rs, "owner_id"), rs.getString("verification_status"),
                        rs.getString("status"))).orElseThrow(ApiException::notFound);
    }

    private static String optional(String note) {
        String cleaned = Text.clean(note);
        Text.checks().require(cleaned == null || cleaned.length() <= 500, "note", "Use at most 500 characters.").verify();
        return cleaned;
    }

    private static Map<String, Object> meta(String note, int published) {
        Map<String, Object> meta = new java.util.LinkedHashMap<>();
        if (note != null) meta.put("note", note);
        meta.put("eventsPublished", published);
        return meta;
    }

    private static String select() {
        return "SELECT o.id, o.slug, o.name, o.owner_id, o.verification_status, o.created_at, r.id AS request_id, r.evidence, r.created_at AS requested_at, "
                + "(SELECT count(*) FROM irl.events e WHERE e.organizer_id = o.id AND e.status <> 'removed') AS event_count, "
                + "coalesce(r.created_at, o.created_at) AS sort_time, " + Images.columns("m", "logo")
                + " FROM irl.organizers o LEFT JOIN LATERAL (SELECT x.id, x.evidence, x.created_at FROM irl.organizer_verification_requests x "
                + "WHERE x.organizer_id = o.id ORDER BY (x.status = 'pending') DESC, x.created_at DESC LIMIT 1) r ON true "
                + "LEFT JOIN irl.media_assets m ON m.id = o.logo_media_id AND m.status = 'ready'";
    }

    private Row row(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        String verification = rs.getString("verification_status");
        return new Row(new OrganizerSummary(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("name"), images.read(rs, "logo"), verification.equals("verified")),
                Db.uuid(rs, "owner_id"), verification, rs.getString("evidence"), Db.uuid(rs, "request_id"), Db.instant(rs, "requested_at"),
                rs.getLong("event_count"), Db.instant(rs, "sort_time"));
    }

    private List<AdminOrganizerRow> map(List<Row> rows) {
        Map<UUID, UserSummary> owners = users.summaries(rows.stream().map(Row::owner).toList());
        return rows.stream().map(r -> new AdminOrganizerRow(r.organizer(), owners.get(r.owner()), r.verification(), r.evidence(), r.requestId(),
                r.requestedAt(), r.events())).toList();
    }
}
