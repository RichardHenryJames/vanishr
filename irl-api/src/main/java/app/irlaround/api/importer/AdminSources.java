package app.irlaround.api.importer;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.admin.Keyset;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.model.Dtos.EventSourceRow;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Event sources. A source whose permission is not {@code permitted} can never be switched on through this API, whatever its kind
 * (the database itself only insists for partner_api and public_feed; we are stricter so that "may we use this data?" is always
 * answered first). The admin gets a clear 409 instead of a constraint error, and withdrawing permission from a source that is
 * switched on needs it to be switched off in the same request.
 */
@Service
public class AdminSources {
    static final List<String> KINDS = List.of("manual", "admin", "partner_api", "public_feed", "csv", "editorial");
    static final List<String> OWN_KINDS = List.of("manual", "organizer", "admin", "csv", "editorial", "demo");
    static final List<String> PERMISSIONS = List.of("permitted", "pending", "unknown");

    /** Create: kind and name are required. Update: only fields that are present change (an empty text clears baseUrl, termsUrl and licenseNote). */
    public record SourceInput(String kind, String name, UUID cityId, String baseUrl, String termsUrl, String licenseNote, String permissionStatus,
                              Integer refreshIntervalMinutes, Boolean enabled) { }

    public record SourceRun(UUID id, Instant startedAt, Instant finishedAt, int created, int updated, int skipped, int duplicates, int errors, String note) { }

    private record Current(String kind, String name, UUID cityId, String baseUrl, String termsUrl, String licenseNote, String permission, Integer refresh,
                           boolean enabled) { }

    private final Db db;
    private final AuditLog audit;

    public AdminSources(Db db, AuditLog audit) {
        this.db = db;
        this.audit = audit;
    }

    public Cursors.Page<EventSourceRow> list(String kind, Boolean enabled, String permission, String cursor, Integer requestedLimit) {
        if (kind != null && !kind.isBlank() && !KINDS.contains(kind) && !OWN_KINDS.contains(kind) && !kind.equals("organizer"))
            throw ApiException.invalid("kind", "Unknown source kind.");
        if (permission != null && !permission.isBlank() && !PERMISSIONS.contains(permission)) throw ApiException.invalid("permission", "Use permitted, pending or unknown.");
        int limit = Cursors.limit(requestedLimit);
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        StringBuilder sql = new StringBuilder(select()).append(" WHERE TRUE");
        if (kind != null && !kind.isBlank()) {
            sql.append(" AND s.kind = :kind");
            Db.add(p, "kind", kind);
        }
        if (enabled != null) {
            sql.append(" AND s.enabled = :enabled");
            Db.add(p, "enabled", enabled);
        }
        if (permission != null && !permission.isBlank()) {
            sql.append(" AND s.permission_status = :permission");
            Db.add(p, "permission", permission);
        }
        Keyset.after(sql, p, cursor, "s.created_at", "s.id", false, true);
        sql.append(Keyset.order("s.created_at", "s.id", false)).append(" LIMIT :limit");
        List<Object[]> rows = db.list(sql.toString(), p, (rs, i) -> new Object[]{row(rs, i), Db.instant(rs, "created_at")});
        return Keyset.page(rows, limit, r -> (Instant) r[1], r -> ((EventSourceRow) r[0]).id(), shown -> shown.stream().map(r -> (EventSourceRow) r[0]).toList());
    }

    public EventSourceRow one(UUID id) {
        return db.one(select() + " WHERE s.id = :id", Db.p("id", id), AdminSources::row).orElseThrow(ApiException::notFound);
    }

    /** The most recent import runs of one source, newest first. */
    public Cursors.Page<SourceRun> runs(UUID id, String cursor, Integer requestedLimit) {
        one(id);
        int limit = Cursors.limit(requestedLimit);
        MapSqlParameterSource p = Db.p("id", id, "limit", limit + 1);
        StringBuilder sql = new StringBuilder("SELECT id, started_at, finished_at, created_count, updated_count, skipped_count, duplicate_count, error_count, note "
                + "FROM irl.event_source_runs WHERE source_id = :id");
        Keyset.after(sql, p, cursor, "started_at", "id", false, true);
        sql.append(Keyset.order("started_at", "id", false)).append(" LIMIT :limit");
        List<SourceRun> rows = db.list(sql.toString(), p, (rs, i) -> new SourceRun(Db.uuid(rs, "id"), Db.instant(rs, "started_at"), Db.instant(rs, "finished_at"),
                rs.getInt("created_count"), rs.getInt("updated_count"), rs.getInt("skipped_count"), rs.getInt("duplicate_count"), rs.getInt("error_count"), rs.getString("note")));
        return Keyset.page(rows, limit, SourceRun::startedAt, SourceRun::id, shown -> shown);
    }

    @Transactional
    public EventSourceRow create(UUID actor, SourceInput input) {
        if (input == null) throw ApiException.badRequest("Send the source as a JSON object.");
        Text.checks().require(input.kind() != null && KINDS.contains(input.kind()), "kind", "Use manual, admin, partner_api, public_feed, csv or editorial.").verify();
        Current merged = merge(new Current(input.kind(), null, null, null, null, null, "unknown", null, false), input, true);
        UUID id;
        try {
            id = db.one("INSERT INTO irl.event_sources (city_id, kind, name, base_url, terms_url, license_note, permission_status, refresh_interval_minutes, enabled) "
                            + "VALUES (:city, :kind, :name, :base, :terms, :license, :permission, :refresh, :enabled) RETURNING id", params(merged),
                    (rs, i) -> Db.uuid(rs, "id")).orElseThrow();
        } catch (DataIntegrityViolationException e) {
            throw notPermitted();
        }
        audit.record(actor, "source.create", "source", id.toString(), Map.of("kind", merged.kind(), "permission", merged.permission(), "enabled", merged.enabled()));
        return one(id);
    }

    @Transactional
    public EventSourceRow update(UUID actor, UUID id, SourceInput input) {
        if (input == null) throw ApiException.badRequest("Send at least one field to change.");
        Current current = db.one("SELECT kind, name, city_id, base_url, terms_url, license_note, permission_status, refresh_interval_minutes, enabled "
                        + "FROM irl.event_sources WHERE id = :id FOR UPDATE", Db.p("id", id),
                (rs, i) -> new Current(rs.getString("kind"), rs.getString("name"), Db.uuid(rs, "city_id"), rs.getString("base_url"), rs.getString("terms_url"),
                        rs.getString("license_note"), rs.getString("permission_status"), Db.nullableInt(rs, "refresh_interval_minutes"), rs.getBoolean("enabled")))
                .orElseThrow(ApiException::notFound);
        if (input.kind() != null && !input.kind().equals(current.kind()))
            throw ApiException.invalid("kind", "The kind of a source can't be changed. Create a new source instead.");
        Current merged = merge(current, input, false);
        MapSqlParameterSource p = params(merged);
        Db.add(p, "id", id);
        try {
            db.update("UPDATE irl.event_sources SET city_id = :city, name = :name, base_url = :base, terms_url = :terms, license_note = :license, "
                    + "permission_status = :permission, refresh_interval_minutes = :refresh, enabled = :enabled WHERE id = :id", p);
        } catch (DataIntegrityViolationException e) {
            throw notPermitted();
        }
        Map<String, Object> changes = new LinkedHashMap<>();
        if (!merged.permission().equals(current.permission())) changes.put("permission", merged.permission());
        if (merged.enabled() != current.enabled()) changes.put("enabled", merged.enabled());
        if (!merged.name().equals(current.name())) changes.put("name", merged.name());
        audit.record(actor, "source.update", "source", id.toString(), changes);
        return one(id);
    }

    /** Only a source that never produced an event can be deleted; otherwise switch it off and keep the history. */
    @Transactional
    public void delete(UUID actor, UUID id) {
        one(id);
        if (db.exists("SELECT 1 FROM irl.events WHERE source_id = :id", Db.p("id", id)))
            throw ApiException.conflict("This source already has events. Switch it off instead of deleting it.");
        db.update("DELETE FROM irl.event_sources WHERE id = :id", Db.p("id", id));
        audit.record(actor, "source.delete", "source", id.toString(), Map.of());
    }

    private Current merge(Current base, SourceInput in, boolean create) {
        String name = in.name() != null ? Text.clean(in.name()) : base.name();
        UUID city = in.cityId() != null ? in.cityId() : base.cityId();
        String baseUrl = in.baseUrl() != null ? url("baseUrl", in.baseUrl()) : base.baseUrl();
        String terms = in.termsUrl() != null ? url("termsUrl", in.termsUrl()) : base.termsUrl();
        String license = in.licenseNote() != null ? Text.clean(in.licenseNote()) : base.licenseNote();
        String permission = in.permissionStatus() != null ? in.permissionStatus() : base.permission();
        Integer refresh = in.refreshIntervalMinutes() != null ? in.refreshIntervalMinutes() : base.refresh();
        boolean enabled = in.enabled() != null ? in.enabled() : base.enabled();
        Text.checks()
                .require(name != null && name.codePointCount(0, name.length()) >= 2 && name.codePointCount(0, name.length()) <= 80, "name", "Use 2 to 80 characters.")
                .require(license == null || license.length() <= 500, "licenseNote", "Use at most 500 characters.")
                .require(PERMISSIONS.contains(permission), "permissionStatus", "Use permitted, pending or unknown.")
                .require(refresh == null || (refresh >= 15 && refresh <= 10_080), "refreshIntervalMinutes", "Use 15 minutes to 7 days (10080).")
                .require(city == null || db.exists("SELECT 1 FROM irl.cities WHERE id = :c", Db.p("c", city)), "cityId", "That city doesn't exist.").verify();
        if (enabled && !permission.equals("permitted") && (create || in.enabled() != null || in.permissionStatus() != null)) throw notPermitted();
        return new Current(base.kind(), name, city, baseUrl, terms, license, permission, refresh, enabled);
    }

    private static String url(String field, String value) {
        return value.isBlank() ? null : Text.httpsUrl(field, value);
    }

    private static ApiException notPermitted() {
        return ApiException.conflict("This source can't be switched on until its permission is 'permitted'. Record the licence or written permission first.");
    }

    private static MapSqlParameterSource params(Current c) {
        return Db.p("city", c.cityId(), "kind", c.kind(), "name", c.name(), "base", c.baseUrl(), "terms", c.termsUrl(), "license", c.licenseNote(),
                "permission", c.permission(), "refresh", c.refresh(), "enabled", c.enabled());
    }

    private static String select() {
        return "SELECT s.id, s.kind, s.name, s.base_url, s.permission_status, s.enabled, s.last_synced_at, s.license_note, s.created_at, "
                + "s.city_id, s.terms_url, s.refresh_interval_minutes, "
                + "(SELECT count(*) FROM irl.events e WHERE e.source_id = s.id) AS event_count FROM irl.event_sources s";
    }

    private static EventSourceRow row(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        return new EventSourceRow(Db.uuid(rs, "id"), rs.getString("kind"), rs.getString("name"), rs.getString("base_url"), rs.getString("permission_status"),
                rs.getBoolean("enabled"), Db.instant(rs, "last_synced_at"), rs.getLong("event_count"), rs.getString("license_note"),
                Db.uuid(rs, "city_id"), rs.getString("terms_url"), Db.nullableInt(rs, "refresh_interval_minutes"));
    }
}
