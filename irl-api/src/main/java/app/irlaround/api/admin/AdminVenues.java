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
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.safety.ModerationLog;
import app.irlaround.api.users.Users;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Venue moderation: the pending queue, approve and hide, and fixing a place's name or type. */
@Service
public class AdminVenues {
    static final List<String> STATUSES = List.of("active", "pending_review", "hidden");
    static final List<String> SOURCES = List.of("user", "admin", "osm", "curated", "demo");

    public record VenueEdit(String name, String venueType) { }

    public record AdminVenueRow(UUID id, String slug, String citySlug, String name, String venueType, String source, String status, String locality,
                                String address, UserSummary createdBy, Instant createdAt, long reportCount) { }

    private record Row(UUID id, String slug, String citySlug, String name, String venueType, String source, String status, String locality,
                       String address, UUID createdBy, Instant createdAt, long reports) { }

    private final Db db;
    private final Users users;
    private final AuditLog audit;
    private final ModerationLog moderation;

    public AdminVenues(Db db, Users users, AuditLog audit, ModerationLog moderation) {
        this.db = db;
        this.users = users;
        this.audit = audit;
        this.moderation = moderation;
    }

    /** The review queue is oldest first, every other view newest first. */
    public Cursors.Page<AdminVenueRow> list(String status, String source, String type, String city, String q, String cursor, Integer requestedLimit) {
        if (status != null && !status.isBlank() && !STATUSES.contains(status)) throw ApiException.invalid("status", "Use active, pending_review or hidden.");
        if (source != null && !source.isBlank() && !SOURCES.contains(source)) throw ApiException.invalid("source", "Unknown source.");
        if (type != null && !type.isBlank() && !db.exists("SELECT 1 FROM irl.venue_types WHERE id = :t", Db.p("t", type))) throw ApiException.invalid("type", "Unknown venue type.");
        int limit = Cursors.limit(requestedLimit);
        boolean ascending = "pending_review".equals(status);
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        StringBuilder sql = new StringBuilder(select()).append(" WHERE TRUE");
        if (status != null && !status.isBlank()) {
            sql.append(" AND v.status = :status");
            Db.add(p, "status", status);
        }
        if (source != null && !source.isBlank()) {
            sql.append(" AND v.source = :source");
            Db.add(p, "source", source);
        }
        if (type != null && !type.isBlank()) {
            sql.append(" AND v.venue_type = :type");
            Db.add(p, "type", type);
        }
        if (city != null && !city.isBlank()) {
            sql.append(" AND c.slug = :city");
            Db.add(p, "city", city);
        }
        String term = Text.clean(q);
        if (term != null) {
            Db.add(p, "q", "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            sql.append(" AND v.name ILIKE :q ESCAPE '\\'");
        }
        Keyset.after(sql, p, cursor, "v.created_at", "v.id", ascending, true);
        sql.append(Keyset.order("v.created_at", "v.id", ascending)).append(" LIMIT :limit");
        List<Row> rows = db.list(sql.toString(), p, AdminVenues::row);
        return Keyset.page(rows, limit, Row::createdAt, Row::id, this::map);
    }

    public AdminVenueRow one(UUID id) {
        List<Row> rows = db.list(select() + " WHERE v.id = :id", Db.p("id", id), AdminVenues::row);
        if (rows.isEmpty()) throw ApiException.notFound();
        return map(rows).get(0);
    }

    @Transactional
    public AdminVenueRow approve(UUID actor, UUID id, String reason) {
        String note = note(reason);
        String status = lock(id);
        if (status.equals("active")) throw ApiException.conflict("That place is already visible.");
        db.update("UPDATE irl.venues SET status = 'active', updated_at = now() WHERE id = :id", Db.p("id", id));
        moderation.record(actor, "approve", "venue", id.toString(), null, note);
        audit.record(actor, "venue.approve", "venue", id.toString(), meta("from", status, note));
        return one(id);
    }

    @Transactional
    public AdminVenueRow hide(UUID actor, UUID id, String reason) {
        String note = note(reason);
        String status = lock(id);
        if (status.equals("hidden")) throw ApiException.conflict("That place is already hidden.");
        db.update("UPDATE irl.venues SET status = 'hidden', updated_at = now() WHERE id = :id", Db.p("id", id));
        moderation.record(actor, "hide", "venue", id.toString(), null, note);
        audit.record(actor, "venue.hide", "venue", id.toString(), meta("from", status, note));
        return one(id);
    }

    /** Fixes the name and the type; the slug never changes so links keep working. */
    @Transactional
    public AdminVenueRow edit(UUID actor, UUID id, VenueEdit edit) {
        if (edit == null || (edit.name() == null && edit.venueType() == null)) throw ApiException.badRequest("Send a name or a type to change.");
        lock(id);
        Map<String, Object> changes = new java.util.LinkedHashMap<>();
        if (edit.name() != null) {
            String name = Text.clean(edit.name());
            Text.checks().require(name != null && name.codePointCount(0, name.length()) >= 2 && name.codePointCount(0, name.length()) <= 120, "name",
                    "Use 2 to 120 characters.").verify();
            db.update("UPDATE irl.venues SET name = :n, updated_at = now() WHERE id = :id", Db.p("n", name, "id", id));
            changes.put("name", name);
        }
        if (edit.venueType() != null) {
            if (!db.exists("SELECT 1 FROM irl.venue_types WHERE id = :t", Db.p("t", edit.venueType()))) throw ApiException.invalid("venueType", "Choose a known place type.");
            db.update("UPDATE irl.venues SET venue_type = :t, updated_at = now() WHERE id = :id", Db.p("t", edit.venueType(), "id", id));
            changes.put("venueType", edit.venueType());
        }
        audit.record(actor, "venue.edit", "venue", id.toString(), changes);
        return one(id);
    }

    private String lock(UUID id) {
        return db.one("SELECT status FROM irl.venues WHERE id = :id FOR UPDATE", Db.p("id", id), (rs, i) -> rs.getString("status")).orElseThrow(ApiException::notFound);
    }

    private static String note(String reason) {
        String note = Text.clean(reason);
        Text.checks().require(note == null || note.length() <= 500, "reason", "Use at most 500 characters.").verify();
        return note;
    }

    private static Map<String, Object> meta(String key, String value, String note) {
        Map<String, Object> meta = new java.util.LinkedHashMap<>();
        meta.put(key, value);
        if (note != null) meta.put("reason", note);
        return meta;
    }

    private static String select() {
        return "SELECT v.id, v.slug, c.slug AS city_slug, v.name, v.venue_type, v.source, v.status, v.locality, v.address, v.created_by, v.created_at, "
                + "(SELECT count(*) FROM irl.reports r WHERE r.target_type = 'venue' AND r.target_id = v.id::text AND r.status <> 'dismissed') AS reports "
                + "FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id";
    }

    private static Row row(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        return new Row(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("city_slug"), rs.getString("name"), rs.getString("venue_type"),
                rs.getString("source"), rs.getString("status"), rs.getString("locality"), rs.getString("address"), Db.uuid(rs, "created_by"),
                Db.instant(rs, "created_at"), rs.getLong("reports"));
    }

    private List<AdminVenueRow> map(List<Row> rows) {
        Map<UUID, UserSummary> creators = users.summaries(rows.stream().map(Row::createdBy).toList());
        return rows.stream().map(r -> new AdminVenueRow(r.id(), r.slug(), r.citySlug(), r.name(), r.venueType(), r.source(), r.status(), r.locality(),
                r.address(), creators.get(r.createdBy()), r.createdAt(), r.reports())).toList();
    }
}
